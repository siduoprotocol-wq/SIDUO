const SO_CONTRACT_ADDRESS = "0x0cd87a7812ea5E9B87A4B9fb7aA516D509673E3f";
const BSC_CHAIN_ID_HEX = "0x38";

function showTip(msg, isError) {
  const tip = document.getElementById("statusTip");
  tip.style.display = "block";
  tip.style.color = isError ? "#f87171" : "#38bdf8";
  tip.innerText = msg;
}

function getProvider() {
  if (window.ethereum && window.ethereum.providers) {
    const mm = window.ethereum.providers.find(p => p.isMetaMask);
    if (mm) return mm;
  }
  return window.ethereum;
}

async function ethCall(provider, data) {
  return await provider.request({
    method: "eth_call",
    params: [{ to: SO_CONTRACT_ADDRESS, data: data }, "latest"]
  });
}

function decodeHexString(hex) {
  if (!hex || hex === "0x") return "";
  const cleanHex = hex.slice(2);
  if (cleanHex.length >= 128) {
    const len = parseInt(cleanHex.slice(64, 128), 16);
    const strHex = cleanHex.slice(128, 128 + len * 2);
    let result = "";
    for (let i = 0; i < strHex.length; i += 2) {
      result += String.fromCharCode(parseInt(strHex.slice(i, i + 2), 16));
    }
    return result;
  }
  return "";
}

function formatBigIntUnits(hexValue, decimals) {
  const val = BigInt(hexValue || "0x0");
  const divisor = 10n ** BigInt(decimals);
  const integerPart = val / divisor;
  const fractionPart = val % divisor;
  const fractionStr = fractionPart.toString().padStart(decimals, "0").slice(0, 4).replace(/0+$/, "");
  const formattedInt = integerPart.toLocaleString("en-US");
  return fractionStr ? `${formattedInt}.${fractionStr}` : formattedInt;
}

async function ensureBSCNetwork(provider) {
  const currentChainId = await provider.request({ method: "eth_chainId" });
  if (currentChainId !== BSC_CHAIN_ID_HEX) {
    showTip("正在请求切换到 BNB Chain 主网，请在钱包中确认...", false);
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: BSC_CHAIN_ID_HEX }]
      });
    } catch (err) {
      if (err.code === 4902) {
        await provider.request({
          method: "wallet_addEthereumChain",
          params: [{
            chainId: BSC_CHAIN_ID_HEX,
            chainName: "BNB Smart Chain Mainnet",
            nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
            rpcUrls: ["https://binance.org"],
            blockExplorerUrls: ["https://bscscan.com"]
          }]
        });
      } else {
        throw new Error("请在 MetaMask 插件中手动切换到 BNB Smart Chain 主网");
      }
    }
  }
}

async function handleMemberLogin() {
  const provider = getProvider();
  if (!provider) {
    showTip("未检测到 MetaMask 钱包，请确认已解锁 MetaMask 插件！", true);
    return;
  }

  const btn = document.getElementById("connectBtn");
  btn.disabled = true;
  btn.innerText = "请在 MetaMask 弹窗中确认...";
  showTip("正在唤醒 MetaMask（如未自动弹出，请点击浏览器右上角红色角标的狐狸图标）...", false);

  try {
    const accounts = await provider.request({ method: "eth_requestAccounts" });
    const address = accounts[0];

    await ensureBSCNetwork(provider);

    showTip("请在 MetaMask 中签名以验证会员身份（免费，不消耗 Gas）...", false);
    const loginMsg = `欢迎登录 SIDUO (SO) 会员中心\n钱包地址: ${address}\n时间戳: ${new Date().toISOString()}`;
    const msgHex = "0x" + Array.from(new TextEncoder().encode(loginMsg))
      .map(b => b.toString(16).padStart(2, "0")).join("");

    const signature = await provider.request({
      method: "personal_sign",
      params: [msgHex, address]
    });

    document.getElementById("statusTip").style.display = "none";
    document.getElementById("memberStatus").style.display = "block";
    document.getElementById("userAddressText").innerText = address;
    btn.innerText = "会员已登录";

    await loadSOContractData(provider, address);
    console.log("管理后台预留接口数据已就绪:", { address, signature });

  } catch (error) {
    showTip("操作取消或失败: " + (error.message || JSON.stringify(error)), true);
    btn.disabled = false;
    btn.innerText = "连接 MetaMask 并签名登录";
  }
}

async function loadSOContractData(provider, userAddress) {
  document.getElementById("assetCard").style.display = "block";
  document.getElementById("contractAddr").innerText = SO_CONTRACT_ADDRESS;

  try {
    const SEL_NAME = "0x06fdde03";
    const SEL_SYMBOL = "0x95d89b41";
    const SEL_DECIMALS = "0x313ce567";
    const SEL_TOTAL_SUPPLY = "0x18160ddd";
    const paddedAddr = userAddress.toLowerCase().replace("0x", "").padStart(64, "0");
    const SEL_BALANCE_OF = "0x70a08231" + paddedAddr;

    const [nameHex, symbolHex, decimalsHex, totalSupplyHex, balanceHex] = await Promise.all([
      ethCall(provider, SEL_NAME),
      ethCall(provider, SEL_SYMBOL),
      ethCall(provider, SEL_DECIMALS),
      ethCall(provider, SEL_TOTAL_SUPPLY),
      ethCall(provider, SEL_BALANCE_OF)
    ]);

    const name = decodeHexString(nameHex) || "SIDUO";
    const symbol = decodeHexString(symbolHex) || "SO";
    const decimals = parseInt(decimalsHex, 16) || 18;

    const formattedTotal = formatBigIntUnits(totalSupplyHex, decimals);
    const formattedBal = formatBigIntUnits(balanceHex, decimals);

    document.getElementById("tokenMeta").innerText = `${name} (${symbol})`;
    document.getElementById("totalSupply").innerText = `${formattedTotal} ${symbol}`;
    document.getElementById("userBalance").innerText = `${formattedBal} ${symbol}`;

    const explorerBase = "https://bscscan.com";
    document.getElementById("userTxLink").href = `${explorerBase}${SO_CONTRACT_ADDRESS}?a=${userAddress}`;
    document.getElementById("contractTxLink").href = `${explorerBase}${SO_CONTRACT_ADDRESS}`;
  } catch (err) {
    console.error(err);
    document.getElementById("userBalance").innerText = "读取失败，请确认网络已切至 BSC 主网";
  }
}

window.addEventListener("load", () => {
  const btn = document.getElementById("connectBtn");
  if (btn) btn.addEventListener("click", handleMemberLogin);
  const provider = getProvider();
  if (provider) {
    provider.on("accountsChanged", () => window.location.reload());
    provider.on("chainChanged", () => window.location.reload());
  }
});
