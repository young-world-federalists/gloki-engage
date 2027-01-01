// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Application-wide settings, deployed once by the central application account
// and made public. It records where the verification contract lives, and which
// agent hosts it: the verification contract is deployed by the first person to
// get verified, on their own agent, who joins this contract as a guest to
// publish where it is. And it records the forum, which the application
// account deploys itself.
//
// Everyone reads the list from the first host, so who records it first decides
// where the list is. Only the founder, whom the application account names, may:
// until one is named nobody can start the list. Naming another founder changes
// nothing while a list is recorded; it counts at the next start, after a reset.
//
// The list takes no partners, so the founder's node is the only one that holds
// it: theirs is the only host entry, and only they may change its address. What
// a guest writes is short: the public read (10 million gas) and the owner's
// reset must always fit.
contract ApplicationSettings {
    uint256 private constant MAX_NODE = 200; // bytes: a node's address
    uint256 private constant MAX_ID = 100; // bytes: a contract id is 66

    struct Host {
        string server;
        address agent;
    }

    address public owner;
    address private founder; // may record the list first; zero = nobody yet
    string private verification;
    uint256 private since;
    Host[] private hosts; // none, or the founder's
    mapping(address => uint256) private hostIndex; // 1-based into hosts
    string private forum;

    constructor() {
        owner = msg.sender;
    }

    function approve_guest(address) external pure returns (bool) {
        return true;
    }

    // Everyone uses the settings as a guest. No one joins as a partner: a
    // partner's node holds the whole record, and the contract waits for it
    // whenever it is away.
    function approve_partner(address) external pure returns (bool) {
        return false;
    }

    // The founder's call fixes the contract id; a different id later is refused.
    // Afterwards the agent who made it may change their own node's address, also
    // when another founder has been named since: until a reset it is their list.
    function register_verification(string memory server, string memory contract_id) external {
        require(bytes(server).length > 0 && bytes(contract_id).length > 0, "server and contract are required");
        require(bytes(server).length <= MAX_NODE && bytes(contract_id).length <= MAX_ID, "Too long");
        if (bytes(verification).length == 0) {
            require(founder != address(0) && msg.sender == founder, "Only the named founder can start verification");
            verification = contract_id;
            since = block.timestamp;
            hosts.push(Host(server, msg.sender));
            hostIndex[msg.sender] = hosts.length;
        } else {
            require(keccak256(bytes(verification)) == keccak256(bytes(contract_id)), "Verification has already started");
            uint256 i = hostIndex[msg.sender];
            require(i != 0, "Only the founder's node holds the list");
            hosts[i - 1].server = server;
        }
    }

    // Who may record the list first, now and after every reset.
    function set_founder(address agent) external {
        require(msg.sender == owner, "Only the application account can name the founder");
        founder = agent;
    }

    function get_founder() external view returns (address) {
        return founder;
    }

    // The operator's way out if the recorded contract is wrong or lost. The
    // founder named above stays named, and starts the next one.
    function reset_verification() external {
        require(msg.sender == owner, "Only the application account can reset verification");
        for (uint256 i = 0; i < hosts.length; i++) delete hostIndex[hosts[i].agent];
        delete hosts;
        delete verification;
        delete since;
    }

    function set_forum(string memory contract_id) external {
        require(msg.sender == owner, "Only the application account can set the forum");
        require(bytes(contract_id).length <= MAX_ID, "Too long");
        forum = contract_id;
    }

    function get_forum() external view returns (string memory) {
        return forum;
    }

    function get_verification() external view returns (string memory contract_id, Host[] memory verification_hosts) {
        return (verification, hosts);
    }
}
