// Checks the browser module's key wraps against Go's standard library.
//
// A key wrap is plain HPKE (RFC 9180, base mode) with KEM 0x647a (X-Wing),
// HKDF-SHA256 and ChaCha20-Poly1305, which crypto/hpke implements from Go
// 1.26. This program uses nothing outside the standard library.
//
//	go run . ../../src/services/crypto/vectors/gk1.json ../../src/services/crypto/vectors/go-interop.json
//
// It does two things:
//
//  1. Opens every wrap in gk1.json (made by the TypeScript module) and checks
//     that Go recovers the epoch secret.
//  2. Seals each epoch secret to each device key itself, with fresh
//     randomness, and writes the result to go-interop.json, which the
//     TypeScript tests then open.
package main

import (
	"bytes"
	"crypto/hpke"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"runtime"
)

const headerLength = 6

type vectors struct {
	Ring    string `json:"ring"`
	Devices []struct {
		Seed      string `json:"seed"`
		PublicKey string `json:"public_key"`
	} `json:"devices"`
	Epochs []struct {
		Epoch  uint32 `json:"epoch"`
		Secret string `json:"secret"`
	} `json:"epochs"`
	Wraps []struct {
		Epoch    uint32 `json:"epoch"`
		Device   int    `json:"device"`
		HPKEInfo string `json:"hpke_info"`
		HPKEAAD  string `json:"hpke_aad"`
		Wrap     string `json:"wrap"`
	} `json:"wraps"`
}

type sealed struct {
	Epoch  uint32 `json:"epoch"`
	Device int    `json:"device"`
	Wrap   string `json:"wrap"`
}

type output struct {
	Description string   `json:"description"`
	Wraps       []sealed `json:"wraps"`
}

func unhex(s string) []byte {
	b, err := hex.DecodeString(s)
	if err != nil {
		fail("bad hex in the vectors: %v", err)
	}
	return b
}

func fail(format string, args ...any) {
	fmt.Fprintf(os.Stderr, format+"\n", args...)
	os.Exit(1)
}

func main() {
	if len(os.Args) != 3 {
		fail("usage: go run . <gk1.json> <go-interop.json>")
	}
	raw, err := os.ReadFile(os.Args[1])
	if err != nil {
		fail("%v", err)
	}
	var v vectors
	if err := json.Unmarshal(raw, &v); err != nil {
		fail("%v", err)
	}

	kem, kdf, aead := hpke.MLKEM768X25519(), hpke.HKDFSHA256(), hpke.ChaCha20Poly1305()
	if kem.ID() != 0x647a || kdf.ID() != 0x0001 || aead.ID() != 0x0003 {
		fail("unexpected HPKE identifiers: %#x %#x %#x", kem.ID(), kdf.ID(), aead.ID())
	}

	secrets := map[uint32][]byte{}
	for _, e := range v.Epochs {
		secrets[e.Epoch] = unhex(e.Secret)
	}

	// The same seed must give the same public key in both implementations.
	privateKeys := make([]hpke.PrivateKey, len(v.Devices))
	for i, d := range v.Devices {
		sk, err := kem.NewPrivateKey(unhex(d.Seed))
		if err != nil {
			fail("device %d: %v", i, err)
		}
		if !bytes.Equal(sk.PublicKey().Bytes(), unhex(d.PublicKey)[headerLength:]) {
			fail("device %d: Go derives a different public key from the seed", i)
		}
		privateKeys[i] = sk
	}

	// 1. Go opens what TypeScript sealed.
	for i, w := range v.Wraps {
		wrap, info, aad := unhex(w.Wrap), unhex(w.HPKEInfo), unhex(w.HPKEAAD)
		if !bytes.Equal(wrap[:len(aad)], aad) {
			fail("wrap %d: the listed aad is not the wrap's prefix", i)
		}
		enc, ct := wrap[len(aad):len(aad)+1120], wrap[len(aad)+1120:]
		recipient, err := hpke.NewRecipient(enc, privateKeys[w.Device], kdf, aead, info)
		if err != nil {
			fail("wrap %d: %v", i, err)
		}
		secret, err := recipient.Open(aad, ct)
		if err != nil {
			fail("wrap %d: Go cannot open it: %v", i, err)
		}
		if !bytes.Equal(secret, secrets[w.Epoch]) {
			fail("wrap %d: Go recovered a different secret", i)
		}
	}
	fmt.Printf("opened %d TypeScript wraps with %s crypto/hpke\n", len(v.Wraps), runtime.Version())

	// 2. Go seals, for TypeScript to open.
	out := output{Description: "Key wraps sealed by " + runtime.Version() +
		" crypto/hpke (tools/crypto-interop) to the device keys of gk1.json. hpke.test.ts opens them."}
	for _, w := range v.Wraps {
		info, aad := unhex(w.HPKEInfo), unhex(w.HPKEAAD)
		enc, sender, err := hpke.NewSender(privateKeys[w.Device].PublicKey(), kdf, aead, info)
		if err != nil {
			fail("%v", err)
		}
		ct, err := sender.Seal(aad, secrets[w.Epoch])
		if err != nil {
			fail("%v", err)
		}
		wrap := append(append(append([]byte{}, aad...), enc...), ct...)
		out.Wraps = append(out.Wraps, sealed{Epoch: w.Epoch, Device: w.Device, Wrap: hex.EncodeToString(wrap)})
	}
	encoded, _ := json.MarshalIndent(out, "", "  ")
	if err := os.WriteFile(os.Args[2], append(encoded, '\n'), 0o644); err != nil {
		fail("%v", err)
	}
	fmt.Printf("wrote %d Go wraps to %s\n", len(out.Wraps), os.Args[2])
}
