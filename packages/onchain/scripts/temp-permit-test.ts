
import { ethers } from "hardhat";
import { LeverageGuardV3, IERC20 } from "../typechain-types";
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

async function main() {
    const leverageGuardAddress = "0x5FbDB2315678afecb367f032d93F642f64180aa3";
    const usdcAddress = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"; // Mainnet address, will be faked
    const permit2Address = "0x000000000022D473030F116dDEE9F6B43aC78BA3";

    const [deployer, payer] = await ethers.getSigners();
    console.log(`使用付款钱包: ${payer.address}`);

    const leverageGuard = await ethers.getContractAt("LeverageGuardV3", leverageGuardAddress);

    // On local network, we need to give the payer some fake USDC.
    // We'll just transfer from the deployer who magically has funds.
    const usdcAmount = 100000; // 0.1 USDC (6 decimals)
    
    // Impersonate a whale to get some USDC for the payer
    const usdcWhaleAddress = "0x47ac0Fb4F2D84898e4D9E7b4183B7463A5I1311"; // A known whale address on Base
    await ethers.provider.send("hardhat_impersonateAccount", [usdcWhaleAddress]);
    const usdcWhale = await ethers.getSigner(usdcWhaleAddress);
    
    // Create a fake USDC contract instance to transfer funds
    const usdcContract = await ethers.getContractAt("IERC20", usdcAddress);
    await usdcContract.connect(usdcWhale).transfer(payer.address, usdcAmount * 10);
    console.log(`已为付款钱包 ${payer.address} 准备 ${usdcAmount * 10 / 1000000} USDC`);

    // Payer approves Permit2 to spend their USDC
    await usdcContract.connect(payer).approve(permit2Address, usdcAmount);
    console.log("付款钱包已授权 Permit2");

    const orderId = ethers.encodeBytes32String("test-002");
    const deadline = Math.floor(Date.now() / 1000) + 3600; // 1 hour from now
    const nonce = Math.floor(Math.random() * 100000);

    const permitData = {
        permitted: {
            token: usdcAddress,
            amount: usdcAmount,
        },
        spender: leverageGuardAddress,
        nonce: nonce,
        deadline: deadline,
    };

    const domain = {
        name: "Permit2",
        chainId: 31337, // Hardhat network chainId
        verifyingContract: permit2Address,
    };

    const types = {
        PermitTransferFrom: [
            { name: "permitted", type: "TokenPermissions" },
            { name: "spender", type: "address" },
            { name: "nonce", type: "uint256" },
            { name: "deadline", type: "uint256" },
        ],
        TokenPermissions: [
            { name: "token", type: "address" },
            { name: "amount", type: "uint256" },
        ],
    };

    const signature = await payer.signTypedData(domain, types, permitData);
    console.log("Permit2 签名已生成");

    console.log("正在调用 buyWithPermit2...");
    const tx = await leverageGuard.connect(payer).buyWithPermit2(orderId, permitData, signature);
    await tx.wait();

    console.log("✅ buyWithPermit2 交易成功!");
    console.log("交易哈希:", tx.hash);
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
