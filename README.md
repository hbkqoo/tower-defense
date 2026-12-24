# 殘燭墓園

黑暗奇幻塔防，用 Chrome 就能玩。月夜裡，亡者從墓穴爬出，要撲滅最後一座聖火；在道路兩旁築塔，撐過 10 波並擊敗死靈騎士。

## 開始玩

Windows：雙擊 `start-game.bat`（需要 [Node.js](https://nodejs.org)），瀏覽器會自動開啟 <http://localhost:15289>。

其他系統：

```bash
npm ci
npm run build
npm run preview
```

## 操作

| 按鍵 | 作用 |
|---|---|
| 左鍵 | 選塔位、蓋塔、升級 |
| 右鍵拖曳／Q、E | 旋轉視角 |
| 滾輪 | 縮放 |
| W A S D | 移動視角，R 回到預設視角 |
| 1～4 | 蓋塔（已選塔位時），或選擇升級 |
| X | 拆除，取回 70% 金幣 |
| N | 提早叫下一波，剩越多秒獎勵越多 |
| F／空白鍵／M | 加速／暫停／靜音 |

## 塔與敵人

- 弩箭塔（單體物理）、投石塔（範圍、燃燒）、冰霜塔（減速）、雷電塔（連鎖、無視護甲），每座可升到第 3 級，第 3 級二選一。
- 骷髏兵、骷髏盜賊（快）、骷髏戰士（護甲與盾）、死靈法師（復活同伴）、幽靈（抵擋物理）、死靈騎士（召喚、癱瘓塔）。

## 畫質

第一次開啟時會依顯示卡自動選擇，跑不順會自動調低；暫停選單可改成高、中、低，也看得到目前使用的顯示卡。遊戲中最高約 120 FPS，標題與暫停時約 60 FPS，避免筆電發熱。遊戲使用 WebGPU；瀏覽器不支援時自動改用 WebGL2，第一次載入會比較久。筆電有兩張顯示卡時，Windows「設定 → 系統 → 顯示器 → 圖形」可指定 Chrome 使用高效能顯示卡。

## 開發

```bash
npm run dev                                                # http://localhost:15288
npm test                                                   # 遊戲規則與關卡測試
python tools/smoke.py http://localhost:15289 shots         # 真實瀏覽器操作測試（需要 Playwright，先 npm run preview）
python tools/perf.py http://localhost:15289                # 各畫質的影格時間
node tools/fetch_assets.mjs && npm run assets              # 重新下載並產生模型與貼圖
python -I tools/build_audio.py                             # 重新下載並混音（需要 ffmpeg）
```

`src/sim` 是純遊戲規則（固定每秒 60 步，不依賴畫面），`src/render` 是畫面，`src/ui` 是介面，`src/app.ts` 把規則事件轉成畫面與聲音。數值都在 `src/sim/config.ts`。

模型、貼圖、音效皆為 CC0，來源見 [CREDITS.md](CREDITS.md)。
