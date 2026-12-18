// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// A gloki-engage community: its details, its members and the references to
// its initiatives. Membership is this contract's own list, separate from the
// contract's partners: a member joins (as a partner or as a guest) and then
// enrolls. An initiative lives on its creator's node; the community keeps
// only where to find it.
//
// A community is open, or for its members only: its founder chooses when
// creating it, for good. In a members-only community
//   - a person joins only once a member has let them in by their agent id
//     (let_in): the contract refuses every other join, as a partner or a guest;
//   - every read answers members alone, so a public copy tells a stranger
//     nothing;
//   - members get the reader pass (get_access), which opens the community's
//     issues (GlokiEngageInitiative.sol), each on its creator's node.
// This keeps strangers out. It hides nothing from the nodes of the members,
// who all hold the contract. The pass is part of the deploy, which a node
// receives on joining: so a person who was let in and has joined holds it for
// good, enrolled or not. There is one pass for all the community's issues, it
// never changes, and no one is removed. keep_out helps only before the person
// joins.
//
// Ballot papers. A member registers the public key of a Semaphore identity
// here, once, when they join: their ballot paper for every secret vote of the
// community (ballot/SecretBallot.sol). Whoever sets a vote up copies the keys
// of the members who may vote onto that vote's roll, and every member's
// device checks the roll against this list. A member who lost the device that
// held their identity registers a new key; the earlier ones stay listed,
// because votes set up before still go by them.
contract GlokiEngageCommunity {
    struct Details {
        string name;
        string description;
        address createdBy;
        uint256 createdAt;
    }

    struct Member {
        address agent;
        string node; // the member's node, where their profile lives
        string profile; // the member's Digital Agent profile contract
        uint256 at;
    }

    struct InitiativeRef {
        string node; // the creator's node
        address agent; // the creator
        string contract_id;
        uint256 at;
    }

    Details private details;
    Member[] private members;
    mapping(address => uint256) private memberIndex; // 1-based
    InitiativeRef[] private initiatives;

    struct BallotPaper {
        address agent;
        uint256 key_x; // the public key of the member's Semaphore identity, a point on Baby Jubjub
        uint256 key_y;
        uint256 at;
    }

    BallotPaper[] private ballotPapers; // every key registered, in order: a member's last one is theirs
    // How many ballot papers each member has taken. A member can replace theirs
    // a few times and no more, so the list every device reads stays small.
    uint256 private constant MAX_PAPERS = 10;
    mapping(address => uint256) private paperCount;
    mapping(bytes32 => bool) private keyTaken;

    bool private membersOnly;
    bytes32 private readerPass; // what a member shows to read the community's issues
    mapping(address => bool) private letIn;

    constructor(
        string memory name,
        string memory description,
        string memory node,
        string memory profile,
        bool members_only,
        bytes32 reader_pass
    ) {
        require(members_only == (reader_pass != bytes32(0)), "A members-only community needs a reader pass, an open one has none");
        details = Details(name, description, msg.sender, block.timestamp);
        membersOnly = members_only;
        readerPass = reader_pass;
        _enroll(msg.sender, node, profile);
    }

    // ─── Who may come in, and who may read ──────────────────────────────────

    function approve_partner(address who) external view returns (bool) {
        return _welcome(who);
    }

    function approve_guest(address who) external view returns (bool) {
        return _welcome(who);
    }

    modifier insiders() {
        require(_welcome(msg.sender), "This community is for its members only");
        _;
    }

    modifier onlyMembers(string memory refusal) {
        require(memberIndex[msg.sender] != 0, refusal);
        _;
    }

    // Whether the community is for members only, and its reader pass. An open
    // community answers anyone (false, zero); a members-only one, its own.
    function get_access() external view insiders returns (bool members_only, bytes32 reader_pass) {
        return (membersOnly, readerPass);
    }

    function let_in(address[] memory who) external onlyMembers("Only members can let someone in") {
        for (uint256 i = 0; i < who.length; i++) {
            // An unsigned read comes from the zero address: letting it in would open the community.
            require(who[i] != address(0), "This is not a person's agent id");
            letIn[who[i]] = true;
        }
    }

    // Takes back a let_in the person has not used yet. No one removes a member.
    function keep_out(address who) external onlyMembers("Only members can take this back") {
        letIn[who] = false;
    }

    function is_let_in(address who) external view insiders returns (bool) {
        return letIn[who] || memberIndex[who] != 0;
    }

    function _welcome(address who) private view returns (bool) {
        return !membersOnly || letIn[who] || memberIndex[who] != 0;
    }

    function get_details() external view insiders returns (Details memory) {
        return details;
    }

    function set_details(string memory name, string memory description) external {
        require(msg.sender == details.createdBy, "Only the founder can edit the community");
        details.name = name;
        details.description = description;
    }

    // ─── Members ────────────────────────────────────────────────────────────

    function enroll(string memory node, string memory profile) external insiders {
        _enroll(msg.sender, node, profile);
    }

    function get_members() external view insiders returns (Member[] memory) {
        return members;
    }

    function is_member(address agent) external view insiders returns (bool) {
        return memberIndex[agent] != 0;
    }

    // ─── Ballot papers ──────────────────────────────────────────────────────

    // A member's first ballot paper. The app takes it for them when they join.
    function take_ballot_paper(uint256 key_x, uint256 key_y) external onlyMembers("Only members take a ballot paper") {
        require(paperCount[msg.sender] == 0, "You already have a ballot paper");
        _addPaper(key_x, key_y);
    }

    // A new ballot paper in place of the member's last one, for votes set up
    // from now on. A vote set up before goes by the paper they had then.
    function replace_ballot_paper(uint256 key_x, uint256 key_y) external onlyMembers("Only members take a ballot paper") {
        require(paperCount[msg.sender] > 0, "You have no ballot paper to replace");
        require(paperCount[msg.sender] < MAX_PAPERS, "You have replaced your ballot paper as often as you can");
        _addPaper(key_x, key_y);
    }

    function get_ballot_papers() external view insiders returns (BallotPaper[] memory) {
        return ballotPapers;
    }

    function _addPaper(uint256 key_x, uint256 key_y) private {
        require(_onCurve(key_x, key_y), "Not an identity key");
        bytes32 key = keccak256(abi.encode(key_x, key_y));
        require(!keyTaken[key], "This key is already a ballot paper");
        keyTaken[key] = true;
        paperCount[msg.sender] += 1;
        ballotPapers.push(BallotPaper(msg.sender, key_x, key_y, block.timestamp));
    }

    // Whether (x, y) is a point of Baby Jubjub: a·x² + y² = 1 + d·x²·y² in the
    // field of the proof system the ballots use. The four points with a zero
    // coordinate are refused: they are the keys of no secret, or of the secret
    // everyone knows.
    function _onCurve(uint256 x, uint256 y) private pure returns (bool) {
        uint256 p = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
        if (x == 0 || y == 0 || x >= p || y >= p) return false;
        uint256 xx = mulmod(x, x, p);
        uint256 yy = mulmod(y, y, p);
        return addmod(mulmod(168700, xx, p), yy, p) == addmod(1, mulmod(168696, mulmod(xx, yy, p), p), p);
    }

    // ─── Initiatives ────────────────────────────────────────────────────────

    function add_initiative(string memory node, string memory contract_id)
        external
        onlyMembers("Only members can add an initiative")
    {
        initiatives.push(InitiativeRef(node, msg.sender, contract_id, block.timestamp));
    }

    function get_initiatives() external view insiders returns (InitiativeRef[] memory) {
        return initiatives;
    }

    function _enroll(address agent, string memory node, string memory profile) private {
        uint256 i = memberIndex[agent];
        if (i == 0) {
            members.push(Member(agent, node, profile, block.timestamp));
            memberIndex[agent] = members.length;
        } else {
            members[i - 1].node = node;
            members[i - 1].profile = profile;
        }
    }
}
