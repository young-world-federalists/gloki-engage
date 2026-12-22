// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// A person's door: where people they invited say they want to come in.
//
// A members-only community (GlokiEngageCommunity.sol) admits only people a
// member has let in, and its node refuses everyone else before they can say a
// word to it. So a newcomer used to send the inviter a link by hand. Instead,
// each member who invites has one door, on their own node, and their
// invitation names it: the newcomer's app joins the door as a guest and
// knocks, naming the community, and the inviter's app sees the knock and asks
// them to let the person in (Eston, 22 Dec 2026: "Should be a click to join").
//
// A knock lets no one in: only a member's let_in does. Anyone holding an
// invitation can knock; only the door's owner reads the knocks. The door is
// never made public, and it takes no partners, so the knocks stay on the
// owner's node: a guest receives the deploy (which holds nothing) and the
// outcome of their own calls.
contract CommunityDoor {
    struct Knock {
        address agent; // the person knocking
        string community; // the community they were invited to
        string node; // their node, where their profile lives
        string profile; // their Digital Agent profile contract
        string name; // the name they gave, their own word
        uint256 at;
    }

    // Enough for any honest inviter; a door that fills up is full for good,
    // so a stranger with an invitation cannot make the list unreadable.
    uint256 private constant MAX_KNOCKS = 500;

    address private owner;
    Knock[] private knocks;
    mapping(bytes32 => uint256) private knockIndex; // (agent, community) -> 1-based

    constructor() {
        owner = msg.sender;
    }

    function approve_partner(address) external pure returns (bool) {
        return false;
    }

    // An unsigned call comes from the zero address: it is no one.
    function approve_guest(address who) external pure returns (bool) {
        return who != address(0);
    }

    // Says that the caller wants to join `community`. Knocking again at the
    // same door for the same community brings the knock up to date.
    function knock(string memory community, string memory node, string memory profile, string memory name) external {
        require(msg.sender != address(0) && msg.sender != owner, "This is your own door");
        require(
            bytes(community).length <= 80 && bytes(node).length <= 200 && bytes(profile).length <= 80 && bytes(name).length <= 240,
            "Too long"
        );
        bytes32 key = keccak256(abi.encode(msg.sender, community));
        uint256 i = knockIndex[key];
        if (i != 0) {
            Knock storage k = knocks[i - 1];
            k.node = node;
            k.profile = profile;
            k.name = name;
            k.at = block.timestamp;
            return;
        }
        require(knocks.length < MAX_KNOCKS, "This door is full");
        knocks.push(Knock(msg.sender, community, node, profile, name, block.timestamp));
        knockIndex[key] = knocks.length;
    }

    function get_knocks() external view returns (Knock[] memory) {
        require(msg.sender == owner, "Only the door's owner reads its knocks");
        return knocks;
    }
}
