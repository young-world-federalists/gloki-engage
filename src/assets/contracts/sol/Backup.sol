// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// A person's own copy of their messages, for when their phone or browser loses
// what it holds. Only for people who chose to have one.
//
// Each lives on its owner's own node. Its chunks are locked on the owner's
// device under their recovery code, each for its place in this contract, so one
// that is missing or moved does not open as another. No device key is in them.
//
// It takes no guests and no partners, is never public, emits nothing and
// returns nothing from a write: no one learns from it when a message came.
// Nothing can be taken out again: turning the copy off stops new chunks only.
contract Backup {
    uint256 private constant MAX_CHUNK = 16384;
    uint32 private constant PAGE = 10;

    address private owner;
    bytes32 private keyId; // of the key record the chunks belong to
    bool private open;
    bytes[] private chunks;

    constructor(bytes32 key) {
        owner = msg.sender;
        keyId = key;
        open = true;
    }

    function approve_partner(address) external pure returns (bool) {
        return false;
    }

    function approve_guest(address) external pure returns (bool) {
        return false;
    }

    function set_open(bool on) external {
        require(msg.sender == owner, "Refused");
        open = on;
    }

    function add(uint32 index, bytes memory chunk) external {
        require(msg.sender == owner && open, "Refused");
        require(index == chunks.length && chunk.length != 0 && chunk.length <= MAX_CHUNK, "Refused");
        chunks.push(chunk);
    }

    function get_state() external view returns (bytes32 key, uint32 count, bool isOpen) {
        require(msg.sender == owner, "Refused");
        return (keyId, uint32(chunks.length), open);
    }

    function get_chunks(uint32 from, uint32 limit) external view returns (bytes[] memory page) {
        require(msg.sender == owner && limit <= PAGE, "Refused");
        uint256 n = from < chunks.length ? chunks.length - from : 0;
        if (n > limit) n = limit;
        page = new bytes[](n);
        for (uint256 i = 0; i < n; i++) {
            page[i] = chunks[from + i];
        }
    }
}
