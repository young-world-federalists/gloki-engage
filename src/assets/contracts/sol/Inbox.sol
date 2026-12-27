// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// A person's inbox: where someone who has never written to them leaves a
// request, or the address of the conversation they just opened.
//
// Each person who takes messages has one, on their own node, and their card
// (PersonCard.sol) names it. A sender joins as a guest and calls `introduce`;
// only the owner reads. It is never made public and takes no partners.
//
// Every guest gets an event for every record, with its outcome, so what one
// sender does must look like what any other does: `introduce` never reverts,
// returns nothing and emits nothing. Whatever it does not keep, it drops in
// silence. Guests still see that something was written, and when.
//
// There is one slot per sender and 200 in all. When they are full a new sender
// takes over the slot filled longest ago, in a ring, so strangers cannot fill
// an inbox for good. A sender who writes again keeps their slot, and with it
// their place in the ring. What a slot held stays in the node's records.
contract Inbox {
    struct Intro {
        address from;
        uint64 at;
        uint64 serial; // rises with every intro kept, so the owner sees what is new
        bytes data; // locked for the owner; the app reads the format
    }

    uint32 private constant SLOTS = 200;
    uint32 private constant PAGE = 20;
    uint256 private constant MAX_DATA = 8192;

    address private owner;
    bool private open;
    uint64 private serial;
    uint32 private count; // slots in use
    uint32 private oldest; // once all are in use: the next one to take over
    mapping(uint32 => Intro) private slots;
    mapping(address => uint32) private slotOf; // 1-based

    constructor() {
        owner = msg.sender;
        open = true;
    }

    function approve_partner(address) external pure returns (bool) {
        return false;
    }

    // Asked at the join only: closing the inbox does not remove a guest, so
    // `introduce` checks `open` too. An unsigned call is no one.
    function approve_guest(address who) external view returns (bool) {
        return open && who != address(0);
    }

    function introduce(bytes calldata data) external {
        if (!open || msg.sender == address(0) || msg.sender == owner) return;
        if (data.length == 0 || data.length > MAX_DATA) return;
        uint32 slot = slotOf[msg.sender];
        if (slot == 0) {
            if (count < SLOTS) {
                slot = ++count;
            } else {
                slot = oldest + 1;
                oldest = slot % SLOTS;
                delete slotOf[slots[slot].from];
            }
            slotOf[msg.sender] = slot;
        }
        slots[slot] = Intro(msg.sender, uint64(block.timestamp), ++serial, data);
    }

    function set_open(bool on) external {
        require(msg.sender == owner, "Refused");
        open = on;
    }

    function get_state() external view returns (uint64 lastSerial, uint32 inUse, bool isOpen) {
        require(msg.sender == owner, "Refused");
        return (serial, count, open);
    }

    // By slot, from 0, not by age: order what comes back by `serial`.
    function get_intros(uint32 from, uint32 limit) external view returns (Intro[] memory page) {
        require(msg.sender == owner && limit <= PAGE, "Refused");
        uint32 n = from < count ? count - from : 0;
        if (n > limit) n = limit;
        page = new Intro[](n);
        for (uint32 i = 0; i < n; i++) {
            page[i] = slots[from + i + 1];
        }
    }
}
