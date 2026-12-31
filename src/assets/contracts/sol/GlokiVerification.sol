// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

// The one app-wide verification contract: the single source of truth for who
// is verified. Deployed by the first person to get verified (the founder),
// who becomes its steward. Everyone else uses it as a guest. Every action is
// the signer's own (msg.sender).
//
// Who reads what. The list names people (each record points to a profile), so
// it is not for everyone:
//   - a verified person reads all of it (get_status), as the trust network's
//     own members must be able to check it;
//   - anyone else who signs reads what concerns them (get_mine): their
//     requests, the vouches they hold, the verified people they asked and,
//     as the sequential phase's candidate whom a verified person has vouched
//     for, everyone they must ask (asking alone opens nothing: anyone can
//     ask); and, for agent ids they already know, whether each is verified
//     (get_trust), which the app needs to show and apply a community's rules;
//   - an unsigned read (the public copy) gets a count (get_summary).
// A person finds a verified person to ask outside the app: that person gives
// them their agent id (a link). This keeps the list from strangers. It hides
// nothing from the steward's node, which holds the contract; a guest's node
// is sent the deploy (the founder's node and profile) and, per transaction,
// the function and its result, never who asked whom.
//
// Three phases, by how many people are verified (V):
//   V == 1..3  sequential  one candidate at a time; every verified person
//                          must vouch before register() accepts them.
//   V >= 4     open        any requester; four vouches from verified people.
//
// Anyone may ask for a vouch, so no one's asking may stop another person's
// read or write: what a person writes is short (MAX_NODE, MAX_ID), one person
// asks at most MAX_ASKS people, a read answers at most PAGE requests and PAGE
// vouches (the newest, near enough: an entry that goes is replaced by the last
// one; the paged reads give the rest), no write walks other people's entries,
// and what is dropped leaves the storage.
contract GlokiVerification {
    uint256 private constant OPEN_THRESHOLD = 4;
    uint256 private constant MAX_NODE = 200; // bytes: a node's address
    uint256 private constant MAX_ID = 100; // bytes: a contract id is 66
    uint256 private constant MAX_ASKS = 50;
    uint256 private constant PAGE = 100;

    struct Verified {
        address key;
        uint256 at;
        string method; // founder | sequential | vouches
        address[] vouchers;
        string node;
        string profile;
    }

    struct Request {
        address requester;
        address approver;
        string node;
        string profile;
        uint256 at;
        string status; // pending | approved | declined
    }

    struct Vouch {
        address voucher;
        address requester;
        uint256 at;
    }

    struct Status {
        address steward;
        Verified[] verified;
        address candidate;
        uint256 candidateSince;
        Request[] requests; // waiting on the reader (the newest PAGE), and the candidate's
        Vouch[] vouches; // the newest PAGE, for people not verified yet
    }

    // What a person who is not verified reads about themselves.
    struct Mine {
        address steward;
        uint256 verifiedCount;
        bool verified; // the reader is on the list: get_status answers them
        bool candidateTaken; // sequential phase: someone is being verified
        bool candidate; // and it is the reader
        Verified[] people; // the verified people the reader asked; all of them for the candidate
        Request[] requests; // the reader's own
        Vouch[] vouches; // for the reader
    }

    address public steward;
    address private candidate;
    uint256 private candidateSince;

    address[] private verifiedKeys;
    mapping(address => Verified) private verified;
    mapping(address => bool) private isVerified;

    mapping(bytes32 => Request) private requests; // by _pair(requester, approver)
    mapping(address => address[]) private asked; // requester => the people they asked
    mapping(address => address[]) private waiting; // approver => who waits for their answer
    mapping(bytes32 => uint256) private waitingIndex; // 1-based into waiting[approver]; 0 = not waiting
    Vouch[] private vouches;
    mapping(bytes32 => uint256) private vouchIndex; // 1-based; 0 = none or dropped

    constructor(string memory node, string memory profile) {
        steward = msg.sender;
        _addVerified(msg.sender, "founder", new address[](0), node, profile);
    }

    function approve_guest(address) external pure returns (bool) {
        return true;
    }

    // Everyone but the founder is a guest. No one joins as a partner: the
    // list would wait for that node whenever it is away.
    function approve_partner(address) external pure returns (bool) {
        return false;
    }

    // ─── Reads ──────────────────────────────────────────────────────────────

    modifier signed() {
        require(msg.sender != address(0), "Sign in to read this");
        _;
    }

    function get_summary() external view returns (address steward_, uint256 verified_count, bool candidate_taken) {
        return (steward, verifiedKeys.length, candidate != address(0));
    }

    function get_status() external view returns (Status memory status) {
        require(isVerified[msg.sender], "Only verified people can read the list");
        status.steward = steward;
        status.candidate = candidate;
        status.candidateSince = candidateSince;
        status.verified = new Verified[](verifiedKeys.length);
        for (uint256 i = 0; i < verifiedKeys.length; i++) status.verified[i] = verified[verifiedKeys[i]];
        status.requests = _concerning(msg.sender);
        uint256 n = vouches.length < PAGE ? vouches.length : PAGE;
        status.vouches = _vouchPage(vouches.length - n, n);
    }

    // The rest of the list, for verified people, page by page from `from`:
    // everyone verified, every vouch for people not verified yet, who waits
    // for `approver`'s answer, and everything `requester` asked.
    modifier verifiedReader() {
        require(isVerified[msg.sender], "Only verified people can read the list");
        _;
    }

    function get_verified(uint256 from) external view verifiedReader returns (Verified[] memory page) {
        page = new Verified[](_pageSize(from, verifiedKeys.length));
        for (uint256 i = 0; i < page.length; i++) page[i] = verified[verifiedKeys[from + i]];
    }

    function get_vouches(uint256 from) external view verifiedReader returns (Vouch[] memory) {
        return _vouchPage(from, _pageSize(from, vouches.length));
    }

    function get_requests(address approver, uint256 from) external view verifiedReader returns (Request[] memory page) {
        page = new Request[](_pageSize(from, waiting[approver].length));
        for (uint256 i = 0; i < page.length; i++) page[i] = requests[_pair(waiting[approver][from + i], approver)];
    }

    function get_asked(address requester) external view verifiedReader returns (Request[] memory) {
        return _askedBy(requester);
    }

    function get_mine() external view signed returns (Mine memory mine) {
        address me = msg.sender;
        mine.steward = steward;
        mine.verifiedCount = verifiedKeys.length;
        mine.verified = isVerified[me];
        mine.candidateTaken = candidate != address(0);
        mine.candidate = candidate == me;

        mine.requests = _askedBy(me);
        uint256 n = 0;
        for (uint256 i = 0; i < mine.requests.length; i++) if (vouchIndex[_pair(mine.requests[i].approver, me)] != 0) n++;
        mine.vouches = new Vouch[](n);
        n = 0;
        for (uint256 i = 0; i < mine.requests.length; i++) {
            uint256 v = vouchIndex[_pair(mine.requests[i].approver, me)];
            if (v != 0) mine.vouches[n++] = vouches[v - 1];
        }

        // The people the reader may see, each without who vouched for them.
        // The candidate sees everyone only once one verified person has
        // vouched for them: a stranger can make themself the candidate.
        if (mine.candidate && mine.vouches.length > 0) {
            mine.people = new Verified[](verifiedKeys.length);
            for (uint256 i = 0; i < verifiedKeys.length; i++) mine.people[i] = _bare(verified[verifiedKeys[i]]);
        } else {
            mine.people = new Verified[](mine.requests.length);
            for (uint256 i = 0; i < mine.requests.length; i++) mine.people[i] = _bare(verified[mine.requests[i].approver]);
        }
    }

    // Whether each of these agents is verified. For ids the reader has; it
    // says nothing of people who are on their way.
    function get_trust(address[] memory who) external view signed returns (bool[] memory verified_) {
        verified_ = new bool[](who.length);
        for (uint256 i = 0; i < who.length; i++) verified_[i] = isVerified[who[i]];
    }

    function _bare(Verified storage v) private view returns (Verified memory) {
        return Verified(v.key, v.at, v.method, new address[](0), v.node, v.profile);
    }

    // ─── Requests and vouches ───────────────────────────────────────────────

    function request_vouch(address approver, string memory node, string memory profile) external {
        address requester = msg.sender;
        _checkLengths(node, profile);
        require(requester != approver, "Invalid request");
        require(!isVerified[requester], "You are already verified");
        require(isVerified[approver], "Only verified people can vouch");
        if (_isSequential()) {
            require(candidate == address(0) || candidate == requester, "Someone else is being verified right now");
            if (candidate == address(0)) {
                candidate = requester;
                candidateSince = block.timestamp;
            }
        }
        bytes32 key = _pair(requester, approver);
        if (vouchIndex[_pair(approver, requester)] != 0) return;
        if (requests[key].requester == address(0)) {
            require(asked[requester].length < MAX_ASKS, "You have asked as many people as you can");
            asked[requester].push(approver);
        }
        requests[key] = Request(requester, approver, node, profile, block.timestamp, "pending");
        if (waitingIndex[key] == 0) {
            waiting[approver].push(requester);
            waitingIndex[key] = waiting[approver].length;
        }
    }

    function vouch(address requester) external {
        address voucher = msg.sender;
        require(isVerified[voucher], "Only verified people can vouch");
        require(!isVerified[requester], "Already verified");
        bytes32 asking = _pair(requester, voucher);
        require(requests[asking].requester != address(0), "No request from this person");
        requests[asking].status = "approved";
        _stopWaiting(requester, voucher);
        bytes32 key = _pair(voucher, requester);
        if (vouchIndex[key] == 0) {
            vouches.push(Vouch(voucher, requester, block.timestamp));
            vouchIndex[key] = vouches.length;
        } else {
            vouches[vouchIndex[key] - 1].at = block.timestamp;
        }
    }

    // The requester still reads that they were declined. In the sequential
    // phase everyone must vouch, so one refusal also frees the place, unless
    // someone has vouched for the candidate: then the steward decides.
    function decline_vouch(address requester) external {
        Request storage r = requests[_pair(requester, msg.sender)];
        require(r.requester != address(0), "No request from this person");
        require(_eq(r.status, "pending"), "This request is already settled");
        r.status = "declined";
        delete r.node;
        delete r.profile;
        _stopWaiting(requester, msg.sender);

        if (candidate != requester) return;
        address[] storage approvers = asked[requester];
        for (uint256 i = 0; i < approvers.length; i++) if (vouchIndex[_pair(approvers[i], requester)] != 0) return;
        candidate = address(0);
        candidateSince = 0;
        for (uint256 i = 0; i < approvers.length; i++) if (approvers[i] != msg.sender) _dropRequest(requester, approvers[i]);
        delete asked[requester];
        asked[requester].push(msg.sender);
    }

    // ─── Registration: the only way onto the verified list after the founder ─

    function register(address[] memory vouchers, string memory node, string memory profile) external {
        address newcomer = msg.sender;
        require(!isVerified[newcomer], "You are already verified");
        for (uint256 i = 0; i < vouchers.length; i++) {
            for (uint256 j = 0; j < i; j++) require(vouchers[j] != vouchers[i], "Each voucher may be listed once");
            require(isVerified[vouchers[i]], "Every voucher must be verified");
            require(vouchIndex[_pair(vouchers[i], newcomer)] != 0, "A listed voucher has not vouched for you");
        }
        bool sequential = _isSequential();
        if (sequential) {
            require(candidate == newcomer, "Someone else is being verified right now");
            require(vouchers.length == verifiedKeys.length, "Every verified person must vouch");
        } else {
            require(vouchers.length >= OPEN_THRESHOLD, "Four vouches are needed");
        }
        _addVerified(newcomer, sequential ? "sequential" : "vouches", vouchers, node, profile);
        if (sequential) {
            candidate = address(0);
            candidateSince = 0;
        }
        _dropRequester(newcomer);
    }

    // ─── Steward ────────────────────────────────────────────────────────────

    function reset_candidate() external {
        require(msg.sender == steward, "Only the steward can reset the candidate");
        address current = candidate;
        candidate = address(0);
        candidateSince = 0;
        if (current != address(0)) _dropRequester(current);
    }

    // ─── Helpers ────────────────────────────────────────────────────────────

    function _isSequential() private view returns (bool) {
        return verifiedKeys.length < OPEN_THRESHOLD;
    }

    function _addVerified(
        address key,
        string memory method,
        address[] memory vouchers,
        string memory node,
        string memory profile
    ) private {
        _checkLengths(node, profile);
        verified[key] = Verified(key, block.timestamp, method, vouchers, node, profile);
        isVerified[key] = true;
        verifiedKeys.push(key);
    }

    function _checkLengths(string memory node, string memory profile) private pure {
        require(bytes(node).length <= MAX_NODE && bytes(profile).length <= MAX_ID, "Too long");
    }

    // Drops every request from, and every vouch for, `requester`.
    function _dropRequester(address requester) private {
        address[] storage approvers = asked[requester];
        for (uint256 i = 0; i < approvers.length; i++) _dropRequest(requester, approvers[i]);
        delete asked[requester];
    }

    // One request with its vouch. The caller takes it off asked[requester].
    function _dropRequest(address requester, address approver) private {
        _stopWaiting(requester, approver);
        delete requests[_pair(requester, approver)];
        bytes32 key = _pair(approver, requester);
        uint256 i = vouchIndex[key];
        if (i == 0) return;
        // The last one takes the place of the one that goes.
        Vouch memory last = vouches[vouches.length - 1];
        vouches[i - 1] = last;
        vouchIndex[_pair(last.voucher, last.requester)] = i;
        delete vouchIndex[key];
        vouches.pop();
    }

    function _stopWaiting(address requester, address approver) private {
        bytes32 key = _pair(requester, approver);
        uint256 i = waitingIndex[key];
        if (i == 0) return;
        address[] storage list = waiting[approver];
        address last = list[list.length - 1];
        list[i - 1] = last;
        waitingIndex[_pair(last, approver)] = i;
        delete waitingIndex[key];
        list.pop();
    }

    // At most MAX_ASKS.
    function _askedBy(address requester) private view returns (Request[] memory out) {
        address[] storage approvers = asked[requester];
        out = new Request[](approvers.length);
        for (uint256 i = 0; i < out.length; i++) out[i] = requests[_pair(requester, approvers[i])];
    }

    // The newest PAGE requests waiting on `reader`, then the candidate's others.
    function _concerning(address reader) private view returns (Request[] memory out) {
        address[] storage list = waiting[reader];
        address[] storage approvers = asked[candidate];
        uint256 n = list.length < PAGE ? list.length : PAGE;
        uint256 others = 0;
        for (uint256 i = 0; i < approvers.length; i++) if (waitingIndex[_pair(candidate, approvers[i])] == 0 || approvers[i] != reader) others++;
        out = new Request[](n + others);
        for (uint256 i = 0; i < n; i++) out[i] = requests[_pair(list[list.length - n + i], reader)];
        for (uint256 i = 0; i < approvers.length; i++) {
            if (waitingIndex[_pair(candidate, approvers[i])] == 0 || approvers[i] != reader) out[n++] = requests[_pair(candidate, approvers[i])];
        }
    }

    function _vouchPage(uint256 from, uint256 n) private view returns (Vouch[] memory page) {
        page = new Vouch[](n);
        for (uint256 i = 0; i < n; i++) page[i] = vouches[from + i];
    }

    function _pageSize(uint256 from, uint256 length) private pure returns (uint256) {
        if (from >= length) return 0;
        return length - from < PAGE ? length - from : PAGE;
    }

    function _pair(address a, address b) private pure returns (bytes32) {
        return keccak256(abi.encodePacked(a, b));
    }

    function _eq(string memory a, string memory b) private pure returns (bool) {
        return keccak256(bytes(a)) == keccak256(bytes(b));
    }
}
