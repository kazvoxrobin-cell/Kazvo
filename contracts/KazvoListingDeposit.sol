// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import "./Base.sol";

interface IKazvoMarket {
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
    function getService(uint256 id) external view returns (Service memory);
}

/// @notice Listing deposit (KAZVO utility, stage 2). A seller puts down a fixed KAZVO deposit for one of
/// its Kazvo Market services. The deposit comes back in full once the service has delivered
/// `deliveriesToReturn` calls on time after the deposit was made. If the service is refunded more than
/// `maxRefunds` times first, anyone can send the deposit to the burn address.
/// If a service never gets enough calls, the seller can take the deposit back after `maxLock`,
/// as long as it has not crossed the refund limit.
/// Apps read `isBacked` to show a "deposit" badge next to a listing.
/// @dev No owner, no admin. All settings are fixed at deployment. Delivered and refunded counts are read
/// from the market contract, which only the market itself can change. Tokens can only go back to the
/// depositor or to the burn address.
contract KazvoListingDeposit is Guarded {
    struct Deposit {
        address depositor; // the service's seller at deposit time
        uint128 amount;    // what the contract actually received
        uint64 since;      // deposit time
        uint64 delivered0; // market counts at deposit time
        uint64 refunded0;
    }

    address public constant BURN = 0x000000000000000000000000000000000000dEaD;
    address public immutable token;
    IKazvoMarket public immutable market;
    uint256 public immutable amount;
    uint64 public immutable deliveriesToReturn;
    uint64 public immutable maxRefunds;
    uint64 public immutable maxLock;

    uint256 public totalDeposited;
    uint256 public totalBurned;
    mapping(uint256 => Deposit) public deposits; // serviceId => deposit

    event Deposited(uint256 indexed serviceId, address indexed seller, uint256 amount);
    event Returned(uint256 indexed serviceId, address indexed seller, address to, uint256 amount, bool earned);
    event Burned(uint256 indexed serviceId, address indexed seller, uint256 amount, address caller);

    constructor(address token_, address market_, uint256 amount_, uint64 deliveriesToReturn_, uint64 maxRefunds_, uint64 maxLock_) {
        require(token_.code.length > 0 && market_.code.length > 0, "NOT_CONTRACT");
        require(amount_ > 0 && deliveriesToReturn_ > 0 && maxLock_ >= 7 days, "BAD_SETTINGS");
        token = token_;
        market = IKazvoMarket(market_);
        amount = amount_;
        deliveriesToReturn = deliveriesToReturn_;
        maxRefunds = maxRefunds_;
        maxLock = maxLock_;
    }

    /// @notice Put down the deposit for a service you sell. Approve `amount` KAZVO first.
    function deposit(uint256 serviceId) external nonReentrant {
        IKazvoMarket.Service memory s = market.getService(serviceId);
        require(s.seller == msg.sender, "NOT_SELLER");
        require(s.active, "NOT_ACTIVE");
        require(deposits[serviceId].amount == 0, "ALREADY_DEPOSITED");
        uint256 before = IERC20(token).balanceOf(address(this));
        _pull(token, msg.sender, amount);
        uint256 got = IERC20(token).balanceOf(address(this)) - before;
        require(got > 0, "NOTHING_RECEIVED");
        deposits[serviceId] = Deposit(msg.sender, uint128(got), uint64(block.timestamp), s.delivered, s.refunded);
        totalDeposited += got;
        emit Deposited(serviceId, msg.sender, got);
    }

    /// @notice Where a deposit stands. `earned`: enough on-time deliveries. `unlocked`: maxLock has passed.
    /// `burnable`: too many refunds, anyone can burn it. Only one of `claimable` and `burnable` can be true.
    function status(uint256 serviceId) public view returns (
        bool active, uint256 deliveredSince, uint256 refundedSince, bool earned, bool unlocked, bool claimable, bool burnable
    ) {
        Deposit memory d = deposits[serviceId];
        if (d.amount == 0) return (false, 0, 0, false, false, false, false);
        IKazvoMarket.Service memory s = market.getService(serviceId);
        deliveredSince = s.delivered - d.delivered0;
        refundedSince = s.refunded - d.refunded0;
        earned = deliveredSince >= deliveriesToReturn;
        unlocked = block.timestamp >= d.since + maxLock;
        burnable = refundedSince > maxRefunds;
        claimable = !burnable && (earned || unlocked);
        active = true;
    }

    /// @notice What apps should read: true while a deposit is held for the service and it is not burnable.
    function isBacked(uint256 serviceId) external view returns (bool) {
        (bool active,,,,,, bool burnable) = status(serviceId);
        return active && !burnable;
    }

    /// @notice Take the deposit back to `to` once it is earned or unlocked. Only the depositor can.
    function claim(uint256 serviceId, address to) external nonReentrant {
        Deposit memory d = deposits[serviceId];
        require(d.amount > 0, "NO_DEPOSIT");
        require(msg.sender == d.depositor, "NOT_DEPOSITOR");
        require(to != address(0), "ZERO_TO");
        (,,, bool earned,, bool claimable,) = status(serviceId);
        require(claimable, "NOT_CLAIMABLE");
        delete deposits[serviceId];
        totalDeposited -= d.amount;
        _push(token, to, d.amount);
        emit Returned(serviceId, d.depositor, to, d.amount, earned);
    }

    /// @notice Send a deposit to the burn address once the service has crossed the refund limit. Anyone can.
    function burn(uint256 serviceId) external nonReentrant {
        Deposit memory d = deposits[serviceId];
        require(d.amount > 0, "NO_DEPOSIT");
        (,,,,,, bool burnable) = status(serviceId);
        require(burnable, "NOT_BURNABLE");
        delete deposits[serviceId];
        totalDeposited -= d.amount;
        totalBurned += d.amount;
        _push(token, BURN, d.amount);
        emit Burned(serviceId, d.depositor, d.amount, msg.sender);
    }
}
