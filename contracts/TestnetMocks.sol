// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import "./Base.sol";

/// @notice TESTNET ONLY. Worthless stand-in for USDG that anyone can mint.
contract TestUSDG is ERC20Base {
    constructor() ERC20Base("Test USDG (no value)", "tUSDG") {}
    function faucet() external { _mint(msg.sender, 1_000e6); }
}

/// @notice TESTNET ONLY. Minimal ERC-4626-shaped strategy. "Interest" is whatever someone drips in.
contract TestStrategy is ERC20Base, Guarded {
    address public immutable asset;
    constructor(address asset_) ERC20Base("Test Strategy Share", "tSHARE") { asset = asset_; }

    function totalAssets() public view returns (uint256) { return IERC20(asset).balanceOf(address(this)); }
    function convertToShares(uint256 a) public view returns (uint256) { return a * (totalSupply + 1e3) / (totalAssets() + 1); }
    function convertToAssets(uint256 s) public view returns (uint256) { return s * (totalAssets() + 1) / (totalSupply + 1e3); }
    function deposit(uint256 a, address to) external nonReentrant returns (uint256 s) {
        s = convertToShares(a);
        _pull(asset, msg.sender, a);
        _mint(to, s);
    }
    function redeem(uint256 s, address to, address from) external nonReentrant returns (uint256 a) {
        require(from == msg.sender, "NOT_HOLDER");
        a = convertToAssets(s);
        _burn(from, s);
        _push(asset, to, a);
    }
    function drip(uint256 a) external nonReentrant { _pull(asset, msg.sender, a); }
}
