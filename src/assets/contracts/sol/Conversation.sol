// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// A conversation between two people: their locked messages, in the order they
// arrived.
//
// Whoever accepts a request deploys it, on their own node (the host). The one
// who asked (the peer) joins as a guest; no one else can, and it takes no
// partners and is never public. There is nothing to accept here and no way to
// close it: a declined request leaves no contract, and a visible close would
// tell someone they were shut out. A block is the app's business and leaves no
// trace here.
//
// The contract sees who writes, when and how long each message is, never the
// text: messages are locked on the device under a key of the current epoch,
// and each epoch record carries that key, locked for both people, and signed.
// The app checks the signature; the contract checks only the header it needs:
// the record starts with the epoch number (4 bytes, big-endian) and its
// creator (20 bytes), and a message names its epoch in bytes 6 to 9.
//
// Everyone but the two, and every broken rule, gets the one answer "Refused".
// No write returns or emits anything: the guest gets an event for every record.
contract Conversation {
    struct Msg {
        address sender;
        uint32 seq; // per sender, from 1
        uint64 at;
        bytes envelope;
    }

    uint256 private constant EPOCH_RECORD = 2540;
    uint256 private constant MIN_ENVELOPE = 90;
    uint256 private constant MAX_ENVELOPE = 8704;
    uint32 private constant MAX_SENT = 20000; // per side
    uint32 private constant EPOCH_PAGE = 4;
    uint32 private constant MESSAGE_PAGE = 50;

    address private host;
    address private other; // the peer
    bytes32 private threadId; // chosen by the peer with their request
    bytes[] private epochs; // epoch n is at n - 1
    Msg[] private messages;
    mapping(address => uint32) private sent;

    // `epoch1` and `first` are the peer's, copied from their request.
    constructor(address peer, bytes32 thread, bytes memory epoch1, bytes memory first) {
        require(peer != address(0) && peer != msg.sender, "Refused");
        host = msg.sender;
        other = peer;
        threadId = thread;
        _addEpoch(1, epoch1, peer);
        _add(peer, 1, first);
    }

    function approve_partner(address) external pure returns (bool) {
        return false;
    }

    function approve_guest(address who) external view returns (bool) {
        return who == other;
    }

    function send(uint32 seq, bytes memory envelope) external {
        _onlyTheTwo();
        _add(msg.sender, seq, envelope);
    }

    // If both make the next epoch at once the first wins; the other reads again.
    function new_epoch(uint32 n, bytes memory record) external {
        _onlyTheTwo();
        _addEpoch(n, record, msg.sender);
    }

    function get_state()
        external
        view
        returns (
            address hostAgent,
            address peerAgent,
            bytes32 thread,
            uint32 epoch,
            uint32 hostCount,
            uint32 peerCount,
            uint32 total
        )
    {
        _onlyTheTwo();
        return (host, other, threadId, uint32(epochs.length), sent[host], sent[other], uint32(messages.length));
    }

    // `from` counts from 0: get_epochs(0, ..) starts with epoch 1.
    function get_epochs(uint32 from, uint32 limit) external view returns (bytes[] memory page) {
        _onlyTheTwo();
        require(limit <= EPOCH_PAGE, "Refused");
        uint256 n = _pageLength(epochs.length, from, limit);
        page = new bytes[](n);
        for (uint256 i = 0; i < n; i++) {
            page[i] = epochs[from + i];
        }
    }

    // `from` counts from 0, over both people's messages in arrival order.
    function get_messages(uint32 from, uint32 limit) external view returns (Msg[] memory page) {
        _onlyTheTwo();
        require(limit <= MESSAGE_PAGE, "Refused");
        uint256 n = _pageLength(messages.length, from, limit);
        page = new Msg[](n);
        for (uint256 i = 0; i < n; i++) {
            page[i] = messages[from + i];
        }
    }

    function _onlyTheTwo() private view {
        require(msg.sender == host || msg.sender == other, "Refused");
    }

    function _add(address sender, uint32 seq, bytes memory envelope) private {
        require(seq == sent[sender] + 1 && seq <= MAX_SENT, "Refused");
        require(envelope.length >= MIN_ENVELOPE && envelope.length <= MAX_ENVELOPE, "Refused");
        // Bytes 6 to 9: the epoch whose key locks the message.
        require(uint32(bytes4(_head(envelope) << 48)) == epochs.length, "Refused");
        sent[sender] = seq;
        messages.push(Msg(sender, seq, uint64(block.timestamp), envelope));
    }

    function _addEpoch(uint32 n, bytes memory record, address creator) private {
        require(n == epochs.length + 1 && record.length == EPOCH_RECORD, "Refused");
        bytes32 head = _head(record);
        // Bytes 0 to 3 are the number, 4 to 23 the creator.
        require(uint32(bytes4(head)) == n && address(bytes20(head << 32)) == creator, "Refused");
        epochs.push(record);
    }

    // How many of `length` entries a page from `from` holds.
    function _pageLength(uint256 length, uint256 from, uint256 limit) private pure returns (uint256) {
        if (from >= length) return 0;
        return length - from < limit ? length - from : limit;
    }

    // The first 32 bytes. Only for data already known to be at least that long.
    function _head(bytes memory data) private pure returns (bytes32 head) {
        assembly {
            head := mload(add(data, 32))
        }
    }
}
