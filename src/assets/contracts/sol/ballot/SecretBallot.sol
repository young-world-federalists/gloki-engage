// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// Not audited.
//
// A secret ballot for one group of voters, as standard Solidity on an
// unchanged ibc-go node. Three ideas:
//
//   1. The roll. Each voter enrols a Semaphore identity commitment in their own
//      name. The contract keeps the commitments in a Merkle tree. The roll
//      closes when voting opens in a poll and stays closed until that poll
//      closes: every ballot of a poll is made for the same roll, so the root a
//      ballot names says nothing about when it was made or by whom.
//   2. The ballot. Anyone may hand in a ballot: the contract checks a
//      zero-knowledge proof that it comes from someone on the roll who has not
//      voted in this poll, and never looks at msg.sender. A ballot box (an
//      ordinary agent that joined as a guest) hands ballots in for voters.
//   3. The seal. A ballot holds a commitment to the choices, and the choices
//      themselves encrypted to a future round of a drand-style beacon. After the
//      close anyone decrypts the ballots and opens them here; the contract
//      checks each opening against its commitment and counts it.
//
// The contract never decrypts and never checks the beacon: a ballot whose
// sealed text does not match its commitment can't be opened by others, and
// stays uncounted unless its voter opens it (README, "Known limits").
import {SemaphoreVerifier} from "./vendor/SemaphoreVerifier.sol";
import {PoseidonT3} from "./vendor/PoseidonT3.sol";

contract SecretBallot {
    /// Depth of the Semaphore circuit the voters' devices prove with. The roll
    /// holds at most 2^TREE_DEPTH voters.
    uint256 public constant TREE_DEPTH = 16;
    uint256 private constant SNARK_SCALAR_FIELD =
        21888242871839275222246405745257275088548364400416034343698204186575808495617;
    uint256 private constant MAX_OPTIONS = 64;
    uint256 private constant MAX_SEALED_BYTES = 2048;
    uint256 private constant MAX_CREDITS = 1_000_000;
    uint256 private constant MAX_LABEL_BYTES = 64;

    uint8 private constant SEALED = 0;
    uint8 private constant COUNTED = 1;
    uint8 private constant SPOILED = 2;

    struct Roll {
        bool open_to_all; // any agent at all may enrol (approve_guest lets everyone in); otherwise only admitted agents
        uint256 size;
        uint256 depth;
        uint256 root;
    }

    struct Poll {
        string question;
        string kind; // "approval" | "quadratic"
        string[] labels; // what each choice stands for, in the organizer's words or ids
        uint256 options; // choices are numbered 0 .. options-1
        uint256 credits; // quadratic: the sum of squared votes a ballot may spend
        uint256 min_roll; // voting opens only once the roll holds this many voters
        uint256 voting_opens_at; // seconds; no ballot is accepted before this time, and from then on the roll takes no one new
        uint256 closes_at; // seconds; no ballot is accepted from this time on
        uint256 opening_ends_at; // seconds; no ballot is opened after this time
        uint256 scope; // what a voter's nullifier is bound to
        string timelock; // JSON: the beacon and round ballots are sealed to
        uint256 cast;
        uint256 counted;
        uint256 spoiled;
        uint256[] totals;
    }

    struct Ballot {
        uint256 nullifier;
        bytes32 commitment;
        bytes sealed_choices;
        uint8 state; // 0 sealed, 1 counted, 2 spoiled
    }

    struct Vote {
        string subject;
        address[] voters; // on the roll, in the order they enrolled
        uint256[] commitments; // each one's identity commitment, in the same order
        address[] admitted; // everyone the organizer put on the voter list
        Poll poll;
        bytes32[] ballots; // the commitment of every ballot cast in the poll
    }

    address public immutable organizer;
    string public title;
    /// What the ballot is about: for an issue's vote, the issue's contract id.
    string public subject;
    SemaphoreVerifier private immutable verifier;
    PoseidonT3 private immutable poseidon;

    Roll private roll;
    mapping(address => bool) private admitted;
    address[] private admittedList;
    mapping(address => uint256) private commitmentOf;
    mapping(uint256 => bool) private enrolled;
    mapping(uint256 => uint256) private sideNodes;
    address[] private voters;
    uint256[] private commitments;

    Poll[] private polls;
    mapping(uint256 => Ballot[]) private ballots;
    mapping(uint256 => mapping(uint256 => uint256)) private ballotOfNullifier; // ballot number, from 1; 0: none

    constructor(string memory title_, string memory subject_, bool open_to_all) {
        organizer = msg.sender;
        title = title_;
        subject = subject_;
        roll.open_to_all = open_to_all;
        verifier = new SemaphoreVerifier();
        poseidon = new PoseidonT3();
    }

    /// Voters and ballot boxes use the contract as guests of the organizer's node.
    function approve_guest(address) external pure returns (bool) {
        return true;
    }

    /// No one joins as a partner: the vote would wait for that node whenever it is away.
    function approve_partner(address) external pure returns (bool) {
        return false;
    }

    modifier onlyOrganizer() {
        require(msg.sender == organizer, "Only the organizer can do this");
        _;
    }

    // ─── The roll ───────────────────────────────────────────────────────────

    function admit(address[] memory agents) external onlyOrganizer {
        for (uint256 i = 0; i < agents.length; i++) {
            if (admitted[agents[i]]) continue;
            admitted[agents[i]] = true;
            admittedList.push(agents[i]);
        }
    }

    /// A voter puts their identity on the roll, once, in their own name. They
    /// give the identity's public key, a point on Baby Jubjub, and the roll
    /// takes its hash (the Semaphore commitment). Taking the hash here, of a
    /// point checked to be on the curve, is what makes a leaf of the roll one
    /// identity: the circuit hashes leaves and inner nodes the same way, so a
    /// free-form "commitment" could be the root of a tree of identities, each
    /// good for a ballot.
    function enroll(uint256 key_x, uint256 key_y) external returns (uint256 root) {
        require(roll.open_to_all || admitted[msg.sender], "You are not admitted to this roll");
        require(!_votingIsOpen(), "Voting has opened: the roll is closed");
        require(commitmentOf[msg.sender] == 0, "You are already on the roll");
        require(_onCurve(key_x, key_y), "Not an identity key");
        uint256 commitment = poseidon.hash([key_x, key_y]);
        require(commitment != 0, "Invalid commitment");
        require(!enrolled[commitment], "This commitment is already on the roll");
        require(roll.size < 2 ** TREE_DEPTH, "The roll is full");
        commitmentOf[msg.sender] = commitment;
        enrolled[commitment] = true;
        voters.push(msg.sender);
        commitments.push(commitment);
        return _insert(commitment);
    }

    function get_roll() external view returns (Roll memory) {
        return roll;
    }

    /// Who is on the roll, and each one's commitment, in the order they enrolled.
    function get_roll_members() external view returns (address[] memory agents, uint256[] memory identity_commitments) {
        return (voters, commitments);
    }

    /// Everyone the organizer admitted, in the order they were. One read, the
    /// same for every reader: a device learns where its owner stands without
    /// naming them to the node it asks.
    function get_admitted() external view returns (address[] memory) {
        return admittedList;
    }

    /// Whether voting is open in some poll: its time has come, it has not
    /// closed, and the roll holds the voters it asks for. While that is so the
    /// roll takes no one new. A poll whose time comes with too few voters on
    /// the roll opens when the last of them enrols, and closes the roll then.
    function _votingIsOpen() private view returns (bool) {
        for (uint256 i = 0; i < polls.length; i++) {
            Poll storage p = polls[i];
            if (block.timestamp >= p.voting_opens_at && block.timestamp < p.closes_at && roll.size >= p.min_roll) return true;
        }
        return false;
    }

    // ─── Polls ──────────────────────────────────────────────────────────────

    /// `labels` name the choices, in order. `min_roll` is the smallest roll
    /// voting opens with: with too few voters on the roll, a ballot says too
    /// much about who cast it. `times` holds, in seconds: when voting opens
    /// (until then voters enrol, from then on the roll is closed), when it
    /// closes, and when opening ballots ends. `salt` is any number the organizer's
    /// device picks at random: it keeps a poll's scope, and so its voters'
    /// nullifiers, different from every other poll's.
    function open_poll(
        string memory question,
        string memory kind,
        string[] memory labels,
        uint256 credits,
        uint256 min_roll,
        uint256[3] memory times,
        string memory timelock,
        uint256 salt
    ) external onlyOrganizer returns (uint256 poll_id) {
        bool quadratic = _checkPoll(kind, labels, credits, min_roll, times);
        Poll storage p = polls.push();
        p.question = question;
        p.kind = kind;
        p.labels = labels;
        p.options = labels.length;
        p.credits = quadratic ? credits : 0;
        p.min_roll = min_roll;
        p.voting_opens_at = times[0];
        p.closes_at = times[1];
        p.opening_ends_at = times[2];
        p.timelock = timelock;
        p.scope = _scope(question, salt);
        p.totals = new uint256[](labels.length);
        return polls.length;
    }

    function _checkPoll(
        string memory kind,
        string[] memory labels,
        uint256 credits,
        uint256 min_roll,
        uint256[3] memory times
    ) private view returns (bool quadratic) {
        quadratic = _eq(kind, "quadratic");
        require(quadratic || _eq(kind, "approval"), "Unknown kind of poll");
        require(labels.length >= 1 && labels.length <= MAX_OPTIONS, "Invalid number of options");
        for (uint256 i = 0; i < labels.length; i++) require(bytes(labels[i]).length <= MAX_LABEL_BYTES, "A label is too long");
        require(!quadratic || (credits >= 1 && credits <= MAX_CREDITS), "A quadratic poll needs 1 to 1,000,000 credits");
        require(min_roll >= 3, "A secret ballot needs at least three voters");
        require(times[1] > block.timestamp, "The close must be in the future");
        require(times[0] < times[1], "Voting must open before the close");
        require(times[2] > times[1], "Opening must end after the close");
    }

    /// What a poll's nullifiers are bound to: this contract, its organizer, the moment and the poll's place and question.
    function _scope(string memory question, uint256 salt) private view returns (uint256) {
        return uint256(keccak256(abi.encode(address(this), organizer, block.timestamp, polls.length, question, salt))) >> 8;
    }

    function poll_count() external view returns (uint256) {
        return polls.length;
    }

    function get_poll(uint256 poll_id) external view returns (Poll memory) {
        return _poll(poll_id);
    }

    // ─── Ballots ────────────────────────────────────────────────────────────

    /// Hands in one ballot. The sender is not checked and not recorded.
    /// `root` is the roll's root the proof was made for. It must be the roll as
    /// it stands, which is the same for every ballot of the poll: the roll has
    /// been closed since voting opened. `points` is the Groth16 proof as
    /// Semaphore packs it.
    function cast(
        uint256 poll_id,
        uint256 root,
        uint256 nullifier,
        bytes32 commitment,
        bytes memory sealed_choices,
        uint256[8] memory points
    ) external returns (uint256 ballot_number) {
        Poll storage p = _poll(poll_id);
        require(block.timestamp >= p.voting_opens_at, "Voting has not opened yet");
        require(block.timestamp < p.closes_at, "The poll is closed");
        require(p.counted + p.spoiled == 0, "The poll is being counted");
        require(roll.size >= p.min_roll, "Too few voters are on the roll yet");
        require(root == roll.root, "Unknown roll");
        require(sealed_choices.length > 0 && sealed_choices.length <= MAX_SEALED_BYTES, "Invalid sealed choices");
        require(nullifier < SNARK_SCALAR_FIELD, "Invalid nullifier");
        require(ballotOfNullifier[poll_id][nullifier] == 0, "This voter has already voted");
        uint256 message = uint256(keccak256(abi.encode(commitment, keccak256(sealed_choices))));
        require(
            verifier.verifyProof(
                [points[0], points[1]],
                [[points[2], points[3]], [points[4], points[5]]],
                [points[6], points[7]],
                [root, nullifier, _signal(message), _signal(p.scope)],
                TREE_DEPTH
            ),
            "Invalid proof"
        );
        Ballot storage b = ballots[poll_id].push();
        b.nullifier = nullifier;
        b.commitment = commitment;
        b.sealed_choices = sealed_choices;
        p.cast++;
        ballotOfNullifier[poll_id][nullifier] = ballots[poll_id].length;
        return ballots[poll_id].length;
    }

    /// The receipt: the ballot a nullifier cast in this poll (number 0: none).
    function ballot_of(uint256 poll_id, uint256 nullifier) external view returns (uint256 ballot_number, bytes32 commitment) {
        ballot_number = ballotOfNullifier[poll_id][nullifier];
        if (ballot_number != 0) commitment = ballots[poll_id][ballot_number - 1].commitment;
    }

    /// Up to `limit` ballots, starting at ballot number `first` (from 1).
    function get_ballots(uint256 poll_id, uint256 first, uint256 limit) external view returns (Ballot[] memory page) {
        _poll(poll_id);
        Ballot[] storage all = ballots[poll_id];
        require(first >= 1, "Ballots are numbered from 1");
        if (first > all.length) return new Ballot[](0);
        uint256 n = all.length - first + 1;
        if (n > limit) n = limit;
        page = new Ballot[](n);
        for (uint256 i = 0; i < n; i++) page[i] = all[first - 1 + i];
    }

    /// Everything a voter's page shows of one poll, in one read: what the
    /// ballot is about, the roll, the voter list, the poll, and the commitment
    /// of every ballot cast in it. The same read for every reader: a device
    /// finds its owner's place and its own ballot in the answer without
    /// telling the node it asks who it is or which ballot is its own.
    function get_vote(uint256 poll_id) external view returns (Vote memory v) {
        v.poll = _poll(poll_id);
        v.subject = subject;
        v.voters = voters;
        v.commitments = commitments;
        v.admitted = admittedList;
        Ballot[] storage all = ballots[poll_id];
        v.ballots = new bytes32[](all.length);
        for (uint256 i = 0; i < all.length; i++) v.ballots[i] = all[i].commitment;
    }

    /// Opens ballots after the close, by anyone who decrypted them. `choices` holds
    /// every ballot's choices one after another, `options` numbers per ballot. An
    /// opening that does not match its ballot's commitment refuses the whole call.
    /// A ballot that matches but breaks the poll's rules is spoiled, not counted.
    /// A ballot someone else already opened is skipped, so two counters can't trip each other.
    function open_ballots(
        uint256 poll_id,
        uint256[] memory ballot_numbers,
        uint256[] memory choices,
        bytes32[] memory salts
    ) external returns (uint256 counted, uint256 spoiled) {
        Poll storage p = _poll(poll_id);
        require(block.timestamp >= p.closes_at, "The poll is still open");
        require(block.timestamp < p.opening_ends_at, "Opening has ended");
        uint256 n = p.options;
        require(salts.length == ballot_numbers.length && choices.length == n * ballot_numbers.length, "Mismatched openings");
        bool quadratic = p.credits > 0;
        for (uint256 i = 0; i < ballot_numbers.length; i++) {
            require(ballot_numbers[i] >= 1 && ballot_numbers[i] <= ballots[poll_id].length, "Unknown ballot");
            Ballot storage b = ballots[poll_id][ballot_numbers[i] - 1];
            if (b.state != SEALED) continue;
            uint256[] memory mine = new uint256[](n);
            uint256 cost = 0;
            bool valid = true;
            for (uint256 j = 0; j < n; j++) {
                uint256 v = choices[i * n + j];
                mine[j] = v;
                if (quadratic) {
                    if (v > p.credits) valid = false;
                    else cost += v * v;
                } else if (v > 1) {
                    valid = false;
                }
            }
            require(keccak256(abi.encode(p.scope, mine, salts[i])) == b.commitment, "Opening does not match the ballot");
            if (quadratic && cost > p.credits) valid = false;
            if (valid) {
                for (uint256 j = 0; j < n; j++) p.totals[j] += mine[j];
                b.state = COUNTED;
                counted++;
            } else {
                b.state = SPOILED;
                spoiled++;
            }
        }
        p.counted += counted;
        p.spoiled += spoiled;
    }

    // ─── Internals ──────────────────────────────────────────────────────────

    function _poll(uint256 poll_id) private view returns (Poll storage) {
        require(poll_id >= 1 && poll_id <= polls.length, "Unknown poll");
        return polls[poll_id - 1];
    }

    /// How Semaphore turns a 256-bit value into a circuit signal.
    function _signal(uint256 value) private pure returns (uint256) {
        return uint256(keccak256(abi.encodePacked(value))) >> 8;
    }

    function _eq(string memory a, string memory b) private pure returns (bool) {
        return keccak256(bytes(a)) == keccak256(bytes(b));
    }

    /// Whether (x, y) is a point of Baby Jubjub: a·x² + y² = 1 + d·x²·y² in the proof system's field.
    function _onCurve(uint256 x, uint256 y) private pure returns (bool) {
        uint256 p = SNARK_SCALAR_FIELD;
        if (x >= p || y >= p) return false;
        uint256 xx = mulmod(x, x, p);
        uint256 yy = mulmod(y, y, p);
        return addmod(mulmod(168700, xx, p), yy, p) == addmod(1, mulmod(168696, mulmod(xx, yy, p), p), p);
    }

    /// Adds a leaf to the lean incremental Merkle tree (zk-kit's LeanIMT, as
    /// Semaphore v4 uses it): a node without a right sibling is passed up unchanged.
    function _insert(uint256 leaf) private returns (uint256 node) {
        uint256 index = roll.size;
        uint256 depth = roll.depth;
        if (2 ** depth < index + 1) depth++;
        node = leaf;
        for (uint256 level = 0; level < depth; level++) {
            if ((index >> level) & 1 == 1) node = poseidon.hash([sideNodes[level], node]);
            else sideNodes[level] = node;
        }
        sideNodes[depth] = node;
        roll.size = index + 1;
        roll.depth = depth;
        roll.root = node;
    }
}
