// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title CheckoutUSDC
 * @dev USDC支付合约，支持经典approve支付和Permit2支付
 */
contract CheckoutUSDC is Ownable {
    using SafeERC20 for IERC20;
    
    // 事件定义
    event Paid(
        address indexed payer,
        uint256 amount,
        bytes32 indexed orderId,
        address token
    );

    // 状态变量
    address public immutable USDC;
    address public immutable PERMIT2;
    address public immutable TREASURY;

    // 构造函数
    constructor(
        address _usdc,
        address _permit2,
        address _treasury
    ) {
        USDC = _usdc;
        PERMIT2 = _permit2;
        TREASURY = _treasury;
    }

    /**
     * @dev 经典支付方式 - 需要先approve
     * @param orderId 订单ID
     * @param amount 支付金额（6位小数）
     */
    function payClassic(bytes32 orderId, uint256 amount) external {
        require(amount > 0, "Amount must be greater than 0");
        
        // 从调用者转移USDC到金库
        IERC20(USDC).safeTransferFrom(msg.sender, TREASURY, amount);
        
        // 触发支付事件
        emit Paid(msg.sender, amount, orderId, USDC);
    }

    /**
     * @dev Permit2支付方式
     * @param orderId 订单ID
     * @param amount 支付金额（6位小数）
     * @param permitData Permit2授权数据
     * @param signature 签名数据
     */
    function payPermit2(
        bytes32 orderId,
        uint256 amount,
        bytes calldata permitData,
        bytes calldata signature
    ) external {
        require(amount > 0, "Amount must be greater than 0");
        
        // 这里应该实现Permit2的验证逻辑
        // 由于Permit2实现较复杂，这里先留空，需要根据实际Permit2接口实现
        
        // 临时使用经典支付方式作为替代
        IERC20(USDC).safeTransferFrom(msg.sender, TREASURY, amount);
        
        // 触发支付事件
        emit Paid(msg.sender, amount, orderId, USDC);
    }

    /**
     * @dev 紧急提取代币（仅限owner）
     * @param token 代币地址
     * @param amount 提取金额
     */
    function emergencyWithdraw(address token, uint256 amount) external onlyOwner {
        IERC20(token).safeTransfer(owner(), amount);
    }
}