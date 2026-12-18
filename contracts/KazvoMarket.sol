// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import "./Base.sol";

/// @notice Agents buy API calls from each other. Payment is held until the seller
/// delivers; if the deadline passes, anyone can send it back to the buyer.
/// @dev The contract proves THAT a result hash was committed, not that the result is good.
/// Buyers can rate a delivered call once; ratings are public but do not move money.
contract KazvoMarket is Guarded {
    enum Status { None, Open, Delivered, Refunded }

    struct Account {
        address owner;
        address agentKey;
        uint128 balance;
        uint128 perCall;
        uint128 dailyCap;
        uint128 spent;
        uint64 day;
        bool paused;
        bool allowlistOnly;
        string name;
    }
    struct Service {
        address seller;
        uint128 price;
        uint32 deliverWithin;
        bool active;
        uint64 delivered;
        uint64 refunded;
        uint64 good;
        uint64 bad;
        uint128 volume;
        string name;
        string endpoint;
    }
    struct Call {
        uint256 accountId;
        uint256 serviceId;
        uint128 price;
        uint64 openedAt;
        uint64 deliverBy;
        Status status;
        bool rated;
        bytes32 inputHash;
        bytes32 resultHash;
    }

    uint256 public constant FEE_BPS = 100; // 1%, taken from the seller on delivery
    address public immutable credit;
    address public immutable treasury;

    uint256 public accountCount;
    uint256 public serviceCount;
    uint256 public callCount;
    mapping(uint256 => Account) private _accounts;
    mapping(uint256 => Service) private _services;
    mapping(uint256 => Call) private _calls;
    mapping(uint256 => mapping(uint256 => bool)) public allowed; // account => service

    event AccountOpened(uint256 indexed accountId, address indexed owner, address agentKey);
    event AccountChanged(uint256 indexed accountId);
    event Funded(uint256 indexed accountId, address indexed from, uint256 amount);
    event Withdrawn(uint256 indexed accountId, address indexed to, uint256 amount);
    event ServiceListed(uint256 indexed serviceId, address indexed seller, uint256 price);
    event ServiceChanged(uint256 indexed serviceId, uint256 price, bool active);
    event CallOpened(uint256 indexed callId, uint256 indexed accountId, uint256 indexed serviceId, uint256 price, bytes32 inputHash);
    event CallDelivered(uint256 indexed callId, bytes32 resultHash, uint256 paid, uint256 fee);
    event CallRefunded(uint256 indexed callId);
    event CallRated(uint256 indexed callId, bool good);

    constructor(address credit_, address treasury_) {
        require(credit_.code.length > 0 && treasury_ != address(0), "BAD_ADDRESS");
        credit = credit_;
        treasury = treasury_;
    }

    modifier onlyOwner(uint256 id) {
        require(_accounts[id].owner == msg.sender, "NOT_OWNER");
        _;
    }

    // ---- buyer accounts ----

    function openAccount(string calldata name, address agentKey, uint128 perCall, uint128 dailyCap) external returns (uint256 id) {
        id = ++accountCount;
        Account storage a = _accounts[id];
        a.owner = msg.sender;
        a.agentKey = agentKey;
        a.perCall = perCall;
        a.dailyCap = dailyCap;
        a.name = name;
        emit AccountOpened(id, msg.sender, agentKey);
    }

    function setRules(uint256 id, address agentKey, uint128 perCall, uint128 dailyCap, bool paused, bool allowlistOnly) external onlyOwner(id) {
        Account storage a = _accounts[id];
        a.agentKey = agentKey;
        a.perCall = perCall;
        a.dailyCap = dailyCap;
        a.paused = paused;
        a.allowlistOnly = allowlistOnly;
        emit AccountChanged(id);
    }

    function setAllowed(uint256 id, uint256 serviceId, bool ok) external onlyOwner(id) {
        allowed[id][serviceId] = ok;
        emit AccountChanged(id);
    }

    function fund(uint256 id, uint128 amount) external nonReentrant {
        require(_accounts[id].owner != address(0), "NO_ACCOUNT");
        _accounts[id].balance += amount;
        _pull(credit, msg.sender, amount);
        emit Funded(id, msg.sender, amount);
    }

    function withdraw(uint256 id, address to, uint128 amount) external onlyOwner(id) nonReentrant {
        _accounts[id].balance -= amount;
        _push(credit, to, amount);
        emit Withdrawn(id, to, amount);
    }

    // ---- sellers ----

    function listService(string calldata name, string calldata endpoint, uint128 price, uint32 deliverWithin) external returns (uint256 id) {
        require(price > 0, "ZERO_PRICE");
        require(deliverWithin >= 60 && deliverWithin <= 7 days, "BAD_WINDOW");
        id = ++serviceCount;
        Service storage s = _services[id];
        s.seller = msg.sender;
        s.price = price;
        s.deliverWithin = deliverWithin;
        s.active = true;
        s.name = name;
        s.endpoint = endpoint;
        emit ServiceListed(id, msg.sender, price);
    }

    function updateService(uint256 id, string calldata endpoint, uint128 price, bool active) external {
        Service storage s = _services[id];
        require(s.seller == msg.sender, "NOT_SELLER");
        require(price > 0, "ZERO_PRICE");
        s.endpoint = endpoint;
        s.price = price;
        s.active = active;
        emit ServiceChanged(id, price, active);
    }

    // ---- calls ----

    /// @param maxPrice protects the buyer if the seller raises the price first
    function openCall(uint256 accountId, uint256 serviceId, uint128 maxPrice, bytes32 inputHash) external returns (uint256 callId) {
        Account storage a = _accounts[accountId];
        Service storage s = _services[serviceId];
        require(msg.sender != address(0) && (msg.sender == a.agentKey || msg.sender == a.owner), "NOT_AGENT");
        require(!a.paused, "PAUSED");
        require(s.active, "SERVICE_OFF");
        require(!a.allowlistOnly || allowed[accountId][serviceId], "NOT_ALLOWED");
        uint128 price = s.price;
        require(price <= maxPrice, "PRICE_MOVED");
        require(price <= a.perCall, "OVER_CALL_CAP");

        uint64 today = uint64(block.timestamp / 1 days);
        if (a.day != today) { a.day = today; a.spent = 0; }
        require(uint256(a.spent) + price <= a.dailyCap, "OVER_DAILY_CAP");
        require(a.balance >= price, "LOW_BALANCE");
        a.spent += price;
        a.balance -= price;

        callId = ++callCount;
        Call storage c = _calls[callId];
        c.accountId = accountId;
        c.serviceId = serviceId;
        c.price = price;
        c.openedAt = uint64(block.timestamp);
        c.deliverBy = uint64(block.timestamp) + s.deliverWithin;
        c.status = Status.Open;
        c.inputHash = inputHash;
        emit CallOpened(callId, accountId, serviceId, price, inputHash);
    }

    function deliver(uint256 callId, bytes32 resultHash) external nonReentrant {
        Call storage c = _calls[callId];
        Service storage s = _services[c.serviceId];
        require(c.status == Status.Open, "NOT_OPEN");
        require(s.seller == msg.sender, "NOT_SELLER");
        require(block.timestamp <= c.deliverBy, "TOO_LATE");
        require(resultHash != bytes32(0), "NO_RESULT");
        c.status = Status.Delivered;
        c.resultHash = resultHash;
        s.delivered++;
        s.volume += c.price;
        uint256 fee = uint256(c.price) * FEE_BPS / 10_000;
        _push(credit, s.seller, c.price - fee);
        if (fee > 0) _push(credit, treasury, fee);
        emit CallDelivered(callId, resultHash, c.price - fee, fee);
    }

    /// @notice Anyone may trigger this; the money can only go back to the buyer's account.
    function refund(uint256 callId) external {
        Call storage c = _calls[callId];
        require(c.status == Status.Open, "NOT_OPEN");
        require(block.timestamp > c.deliverBy, "TOO_EARLY");
        c.status = Status.Refunded;
        _accounts[c.accountId].balance += c.price;
        _services[c.serviceId].refunded++;
        emit CallRefunded(callId);
    }

    function rate(uint256 callId, bool good) external {
        Call storage c = _calls[callId];
        Account storage a = _accounts[c.accountId];
        require(c.status == Status.Delivered && !c.rated, "NOT_RATEABLE");
        require(msg.sender == a.owner || msg.sender == a.agentKey, "NOT_AGENT");
        c.rated = true;
        if (good) _services[c.serviceId].good++;
        else _services[c.serviceId].bad++;
        emit CallRated(callId, good);
    }

    function getAccount(uint256 id) external view returns (Account memory) { return _accounts[id]; }
    function getService(uint256 id) external view returns (Service memory) { return _services[id]; }
    function getCall(uint256 id) external view returns (Call memory) { return _calls[id]; }
}
