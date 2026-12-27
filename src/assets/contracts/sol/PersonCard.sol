// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// A person's card: the few lines and links they show about themselves, and
// what someone needs to write to them.
//
// Each person has one, on their own node, and their profile names it. It is
// public: anyone who has its address reads it without signing in. It takes no
// guests and no partners. A guest gets an event for every record of a
// contract, with the state root, so guests of a card would see when its owner
// does anything, such as noting that they blocked someone. Requests to write
// therefore go to another contract (Inbox.sol).
//
// The notes are the owner's own list of people they blocked and the like,
// locked on their device before they get here. Only the owner reads them
// through the contract. Old versions stay in the node's records.
contract PersonCard {
    uint256 private constant MAX_ABOUT = 1200;
    uint256 private constant MAX_LINKS = 3;
    uint256 private constant MAX_LINK = 200;
    uint256 private constant KEY_RECORD = 1258;
    uint256 private constant MAX_INBOX = 80;
    uint256 private constant MAX_NOTES = 16384;
    uint256 private constant DEVICE_RECORD = 135;

    address private owner;
    string private about;
    string[] private links;
    bytes private keyRecord; // the public keys to write to the owner with; empty: not taking messages
    string private inbox; // the owner's Inbox contract
    uint32 private version; // of the notes
    bytes private notes;
    bytes private device; // the one device that reads the owner's messages
    uint32 private deviceVersion;
    uint64 private deviceSince; // when that device became the one

    constructor() {
        owner = msg.sender;
    }

    function approve_partner(address) external pure returns (bool) {
        return false;
    }

    function approve_guest(address) external pure returns (bool) {
        return false;
    }

    function set_page(string memory text, string[] memory urls) external {
        require(msg.sender == owner, "Only the card's owner changes it");
        require(bytes(text).length <= MAX_ABOUT, "Too long");
        require(urls.length <= MAX_LINKS, "Too many links");
        for (uint256 i = 0; i < urls.length; i++) {
            bytes memory url = bytes(urls[i]);
            require(url.length <= MAX_LINK, "Too long");
            require(_isHttps(url), "A link starts with https://");
        }
        about = text;
        links = urls;
    }

    // Whoever changes the key record decides who can read what is written to this
    // person. The app does not ask for a passkey here (contractSources.ts): each
    // reader's device pins the key and warns when it changes. The key and the
    // device it signed go in together, so no one finds one without the other.
    function set_messages(bytes memory record, string memory box, uint32 next, bytes memory deviceRecord) external {
        require(msg.sender == owner, "Only the card's owner changes it");
        require(record.length == 0 || record.length == KEY_RECORD, "Not a key record");
        require(bytes(box).length <= MAX_INBOX, "Too long");
        require((record.length == 0) == (deviceRecord.length == 0), "Not a device record");
        keyRecord = record;
        inbox = box;
        _setDevice(next, deviceRecord);
    }

    function set_device(uint32 next, bytes memory deviceRecord) external {
        require(msg.sender == owner, "Only the card's owner changes it");
        require(keyRecord.length != 0 && deviceRecord.length != 0, "Not a device record");
        _setDevice(next, deviceRecord);
    }

    // The number keeps two of the owner's devices from writing over each other.
    function put_notes(uint32 next, bytes memory sealedNotes) external {
        require(msg.sender == owner, "Only the card's owner changes it");
        require(next == version + 1, "The notes have changed");
        require(sealedNotes.length <= MAX_NOTES, "Too long");
        version = next;
        notes = sealedNotes;
    }

    function get_card()
        external
        view
        returns (
            address cardOwner,
            string memory text,
            string[] memory urls,
            bytes memory record,
            string memory box,
            bytes memory deviceRecord
        )
    {
        return (owner, about, links, keyRecord, inbox, device);
    }

    // When the device changed is told to the owner alone.
    function get_device() external view returns (uint32 current, uint64 since) {
        require(msg.sender == owner, "Only the card's owner reads this");
        return (deviceVersion, deviceSince);
    }

    function get_notes() external view returns (uint32 current, bytes memory sealedNotes) {
        require(msg.sender == owner, "Only the card's owner reads the notes");
        return (version, notes);
    }

    // Bytes 0 to 2 are the format, 3 to 6 the number, 7 to 38 the device's
    // identity key. The number keeps two devices from writing over each other;
    // readers check the signature.
    function _setDevice(uint32 next, bytes memory record) private {
        require(next == deviceVersion + 1, "The device has changed");
        require(record.length == 0 || record.length == DEVICE_RECORD, "Not a device record");
        if (record.length != 0) {
            require(uint32(bytes4(_word(record, 3))) == next, "Not a device record");
            if (device.length == 0 || _word(device, 7) != _word(record, 7)) deviceSince = uint64(block.timestamp);
        }
        deviceVersion = next;
        device = record;
    }

    function _word(bytes memory data, uint256 at) private pure returns (bytes32 word) {
        assembly {
            word := mload(add(add(data, 32), at))
        }
    }

    function _isHttps(bytes memory url) private pure returns (bool) {
        bytes memory start = "https://";
        if (url.length < start.length) return false;
        for (uint256 i = 0; i < start.length; i++) {
            if (url[i] != start[i]) return false;
        }
        return true;
    }
}
