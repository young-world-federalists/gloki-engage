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
//   - a person joins once a member has let them in: by their agent id (let_in),
//     or with an invitation the member made for them before knowing it (invite);
//   - every read answers members alone, so a public copy tells a stranger
//     nothing;
//   - members get the reader pass (get_access), which opens the community's
//     issues (GlokiEngageInitiative.sol), each on its creator's node.
// This keeps strangers out. It hides nothing from the nodes of the members,
// who all hold the contract. A person who was let in and has joined can read
// the pass, enrolled or not, and keep it. There is one pass for all the
// community's issues, it never changes, and no one is removed. keep_out helps
// only before the person joins.
//
// Invitations. A member's invitation is their word, given ahead, that whoever
// holds it may come in: one person, until a date. The link carries a secret
// key made for it alone; the contract knows only its address (the ticket). The
// newcomer signs their own agent id with that key (accept_invitation), so
// neither a node that passes the call on nor anyone who reads the record can
// use the invitation for someone else. A join tells the contract who asks and
// nothing more, so while an invitation is open, anyone may join as a guest: a
// guest who shows no invitation reads nothing and does nothing here. Their
// node is sent the deploy, though, which anyone holding the community's id
// can then read, and hears that something was called and when. So the deploy
// of a members-only community says its name and nothing else: its description,
// its founder's node and profile and the reader pass come after, in set_up.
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

    struct Invitation {
        address by; // the member who made it
        address ticket; // the address of the key the invitation link carries
        uint256 until;
        address used_by; // the person who came in with it; zero while it is open
        bool taken_back;
    }

    uint256 private constant LONGEST_INVITATION = 30 days;
    Invitation[] private invitations;
    mapping(address => uint256) private invitationIndex; // by ticket, 1-based
    uint256[] private waiting; // the invitations that may still be open; the others leave at the next invite

    constructor(string memory name, string memory description, string memory node, string memory profile, bool members_only) {
        details = Details(name, description, msg.sender, block.timestamp);
        membersOnly = members_only;
        if (members_only) {
            require(
                bytes(description).length == 0 && bytes(node).length == 0 && bytes(profile).length == 0,
                "A members-only community gets the rest in set_up"
            );
        } else {
            _enroll(msg.sender, node, profile);
        }
    }

    // The rest of a members-only community, which its deploy must not show. Until then no one is in it.
    function set_up(bytes32 reader_pass, string memory description, string memory node, string memory profile) external {
        require(msg.sender == details.createdBy, "Only the founder sets the community up");
        require(membersOnly, "An open community needs no set-up");
        require(readerPass == bytes32(0), "This community is already set up");
        require(reader_pass != bytes32(0), "A members-only community needs a reader pass");
        readerPass = reader_pass;
        details.description = description;
        _enroll(msg.sender, node, profile);
    }

    // ─── Who may come in, and who may read ──────────────────────────────────

    function approve_partner(address who) external view returns (bool) {
        return _welcome(who);
    }

    // While an invitation is open, anyone: a guest shows theirs in accept_invitation.
    function approve_guest(address who) external view returns (bool) {
        if (_welcome(who)) return true;
        for (uint256 i = 0; i < waiting.length; i++) if (_isOpen(waiting[i])) return true;
        return false;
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

    // ─── Invitations ────────────────────────────────────────────────────────

    // Lets in, ahead, the one person who comes with the key of `ticket` within `valid_for` seconds.
    function invite(address ticket, uint256 valid_for) external onlyMembers("Only members can invite") {
        require(membersOnly, "Anyone can join this community");
        require(ticket != address(0) && invitationIndex[ticket] == 0, "This invitation cannot be used");
        require(valid_for > 0 && valid_for <= LONGEST_INVITATION, "An invitation lasts up to 30 days");
        uint256 until = block.timestamp + valid_for;
        invitations.push(Invitation(msg.sender, ticket, until, address(0), false));
        invitationIndex[ticket] = invitations.length;
        for (uint256 i = waiting.length; i > 0; i--) {
            if (_isOpen(waiting[i - 1])) continue;
            waiting[i - 1] = waiting[waiting.length - 1];
            waiting.pop();
        }
        waiting.push(invitations.length - 1);
    }

    // Closes an invitation no one has used yet.
    function take_back_invitation(address ticket) external {
        uint256 i = invitationIndex[ticket];
        require(i != 0 && invitations[i - 1].by == msg.sender, "This is not your invitation");
        Invitation storage it = invitations[i - 1];
        require(it.used_by == address(0), "Someone has used this invitation");
        require(!it.taken_back, "This invitation is already taken back");
        it.taken_back = true;
    }

    // Uses an invitation: (v, r, s) is its key's signature of invitation_message(the sender).
    function accept_invitation(address ticket, uint8 v, bytes32 r, bytes32 s) external {
        if (_welcome(msg.sender)) return; // in already: the invitation stays for someone else
        uint256 i = invitationIndex[ticket];
        require(i != 0, "This invitation is not known here");
        Invitation storage it = invitations[i - 1];
        require(it.used_by == address(0), "This invitation was used by someone else");
        require(!it.taken_back, "This invitation was taken back");
        require(block.timestamp < it.until, "This invitation has ended");
        require(ecrecover(invitation_message(msg.sender), v, r, s) == ticket, "This invitation is not known here");
        it.used_by = msg.sender;
        letIn[msg.sender] = true;
    }

    function _isOpen(uint256 id) private view returns (bool) {
        Invitation storage it = invitations[id];
        return it.used_by == address(0) && !it.taken_back && block.timestamp < it.until;
    }

    // What an invitation's key signs for the person who uses it.
    function invitation_message(address who) public pure returns (bytes32) {
        return keccak256(abi.encode("Gloki community invitation", who));
    }

    // The invitations this member made: no one else is shown who invited whom.
    function get_my_invitations() external view insiders returns (Invitation[] memory mine) {
        uint256 n = 0;
        for (uint256 i = 0; i < invitations.length; i++) if (invitations[i].by == msg.sender) n++;
        mine = new Invitation[](n);
        n = 0;
        for (uint256 i = 0; i < invitations.length; i++) if (invitations[i].by == msg.sender) mine[n++] = invitations[i];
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
