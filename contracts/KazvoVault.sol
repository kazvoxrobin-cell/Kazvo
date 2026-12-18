// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import "./Base.sol";

interface IStrategy {
    function asset() external view returns (address);
    function deposit(uint256 assets, address receiver) external returns (uint256 shares);
    function redeem(uint256 shares, address receiver, address owner) external returns (uint256 assets);
    function convertToAssets(uint256 shares) external view returns (uint256);
}
interface ICredit { function mint(address to, uint256 amount) external; }

/// @notice Deposit USDG into an ERC-4626 strategy and take only the interest, as credits.
/// @dev Each position holds its own strategy shares, so a strategy loss reaches depositors
/// pro rata. Deposits are NOT guaranteed.
contract KazvoVault is Guarded {
    struct Position { uint256 principal; uint256 shares; }
    address public immutable usdg;
    address public immutable credit;
    IStrategy public immutable strategy;
    mapping(address => Position) public positions;

    event Deposited(address indexed user, uint256 amount);
    event Withdrawn(address indexed user, uint256 principal, uint256 received);
    event YieldClaimed(address indexed user, uint256 credits);

    constructor(address usdg_, address credit_, address strategy_) {
        require(IStrategy(strategy_).asset() == usdg_, "WRONG_ASSET");
        usdg = usdg_;
        credit = credit_;
        strategy = IStrategy(strategy_);
    }

    function deposit(uint256 amount) external nonReentrant {
        require(amount > 0, "ZERO");
        _pull(usdg, msg.sender, amount);
        _approve(usdg, address(strategy), amount);
        uint256 got = strategy.deposit(amount, address(this));
        require(got > 0, "NO_SHARES");
        Position storage p = positions[msg.sender];
        p.principal += amount;
        p.shares += got;
        emit Deposited(msg.sender, amount);
    }

    function value(address user) public view returns (uint256) {
        return strategy.convertToAssets(positions[user].shares);
    }

    function claimable(address user) public view returns (uint256) {
        uint256 v = value(user);
        uint256 p = positions[user].principal;
        return v > p ? v - p : 0;
    }

    /// @param amount principal to exit; pays less than this if the strategy has lost money
    function withdraw(uint256 amount, uint256 minOut) external nonReentrant returns (uint256 out) {
        Position storage p = positions[msg.sender];
        require(amount > 0 && amount <= p.principal, "BAD_AMOUNT");
        uint256 v = value(msg.sender);
        uint256 base = v > p.principal ? v : p.principal;
        uint256 burn = p.shares * amount / base;
        p.principal -= amount;
        p.shares -= burn;
        out = strategy.redeem(burn, msg.sender, address(this));
        require(out >= minOut, "MIN_OUT");
        emit Withdrawn(msg.sender, amount, out);
    }

    function claimYield(address to) external nonReentrant returns (uint256 out) {
        uint256 y = claimable(msg.sender);
        require(y > 0, "NO_YIELD");
        Position storage p = positions[msg.sender];
        uint256 burn = p.shares * y / value(msg.sender);
        require(burn > 0, "NO_YIELD");
        p.shares -= burn;
        out = strategy.redeem(burn, address(this), address(this));
        _approve(usdg, credit, out);
        ICredit(credit).mint(to, out);
        emit YieldClaimed(msg.sender, out);
    }
}
