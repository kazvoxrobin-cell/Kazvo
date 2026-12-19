// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
import "./Base.sol";

/// @notice 1 credit = 1 USDG held here. No owner, no fee, no other way to mint.
contract KazvoCredit is ERC20Base, Guarded {
    address public immutable usdg;

    constructor(address usdg_) ERC20Base("Kazvo Credit", "kCREDIT") {
        require(usdg_.code.length > 0, "NOT_TOKEN");
        usdg = usdg_;
    }

    function mint(address to, uint256 amount) external nonReentrant {
        uint256 beforeBal = IERC20(usdg).balanceOf(address(this));
        _pull(usdg, msg.sender, amount);
        require(IERC20(usdg).balanceOf(address(this)) - beforeBal == amount, "SHORT_TRANSFER");
        _mint(to, amount);
    }

    function redeem(address to, uint256 amount) external nonReentrant {
        _burn(msg.sender, amount);
        _push(usdg, to, amount);
    }
}
