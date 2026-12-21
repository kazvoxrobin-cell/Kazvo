// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import "./Base.sol";

/// @notice Seller Stake. Anyone can lock KAZVO here to show they have something at risk as a seller.
/// Apps (the Kazvo site, the MCP server, agents) read `staked` to rank sellers and to let agents
/// filter to staked sellers only. Unstaking takes 7 days, so a stake cannot be flashed in for a
/// moment and taken out again.
/// @dev No owner, no admin, no slashing, no rewards. Tokens can only ever go back to the staker.
/// The contract counts what it actually received, so a token with a transfer fee cannot inflate stakes.
contract KazvoStake is Guarded {
    struct Stake {
        uint128 staked;    // counts toward the seller's stake
        uint128 leaving;   // requested to unstake, no longer counts, waiting for the cooldown
        uint64 unlockAt;   // when `leaving` can be withdrawn
    }

    uint256 public constant COOLDOWN = 7 days;
    address public immutable token;
    uint256 public totalStaked;
    mapping(address => Stake) public stakes;

    event Staked(address indexed seller, uint256 amount, uint256 total);
    event UnstakeRequested(address indexed seller, uint256 amount, uint256 unlockAt);
    event UnstakeCancelled(address indexed seller, uint256 amount);
    event Withdrawn(address indexed seller, address to, uint256 amount);

    constructor(address token_) {
        require(token_.code.length > 0, "NOT_TOKEN");
        token = token_;
    }

    /// @notice Lock KAZVO. Approve this contract first.
    function stake(uint256 amount) external nonReentrant {
        require(amount > 0, "ZERO");
        uint256 before = IERC20(token).balanceOf(address(this));
        _pull(token, msg.sender, amount);
        uint256 got = IERC20(token).balanceOf(address(this)) - before;
        require(got > 0, "NOTHING_RECEIVED");
        Stake storage s = stakes[msg.sender];
        s.staked += uint128(got);
        totalStaked += got;
        emit Staked(msg.sender, got, s.staked);
    }

    /// @notice Stop counting `amount` now and start the 7-day cooldown. A new request restarts the
    /// cooldown for everything that is waiting.
    function requestUnstake(uint256 amount) external {
        Stake storage s = stakes[msg.sender];
        require(amount > 0 && amount <= s.staked, "TOO_MUCH");
        s.staked -= uint128(amount);
        s.leaving += uint128(amount);
        s.unlockAt = uint64(block.timestamp + COOLDOWN);
        totalStaked -= amount;
        emit UnstakeRequested(msg.sender, amount, s.unlockAt);
    }

    /// @notice Put everything that is waiting back into the stake.
    function cancelUnstake() external {
        Stake storage s = stakes[msg.sender];
        uint256 amount = s.leaving;
        require(amount > 0, "NOTHING_LEAVING");
        s.leaving = 0;
        s.unlockAt = 0;
        s.staked += uint128(amount);
        totalStaked += amount;
        emit UnstakeCancelled(msg.sender, amount);
    }

    /// @notice After the cooldown, send the waiting tokens to `to`.
    function withdraw(address to) external nonReentrant {
        Stake storage s = stakes[msg.sender];
        uint256 amount = s.leaving;
        require(amount > 0, "NOTHING_LEAVING");
        require(block.timestamp >= s.unlockAt, "COOLDOWN");
        require(to != address(0), "ZERO_TO");
        s.leaving = 0;
        s.unlockAt = 0;
        _push(token, to, amount);
        emit Withdrawn(msg.sender, to, amount);
    }

    /// @notice What apps should read: the amount that currently counts for `seller`.
    function stakeOf(address seller) external view returns (uint256) {
        return stakes[seller].staked;
    }
}
