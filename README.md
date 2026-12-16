# 快要到達家了場次

《快要到達家了》Almost Home 香港所有戲院場次頁：今日／聽日上畫時間表、全部場次表、每格一場，買飛去返戲院官方售票頁。每日 9:00、10:00、12:00、14:00（香港時間）自動更新。

## 點開 GitHub Pages

1. 將呢個資料夾 push 去一個 GitHub repo（分支 `main`）。
2. 去 repo 嘅 **Settings → Pages**。
3. **Build and deployment → Source** 揀 **Deploy from a branch**，Branch 揀 `main`、資料夾揀 `/ (root)`，㩒 Save。
4. 等一兩分鐘，頁面會喺 `https://<你的用戶名>.github.io/<repo名>/` 出現。

## 自動更新點運作

- `.github/workflows/update.yml` 每日 01:00、02:00、04:00、06:00 UTC（即香港時間 9:00、10:00、12:00、14:00）自動行，亦可以喺 Actions 頁面手動㩒 **Run workflow** 即刻更新。
- `scripts/update.mjs`（Node，冇外部依賴）去 WMOOV 全港場次表逐日抓今日起 15 日嘅場次，解析戲院、院號、時間、票價、座位情況同官方買飛連結，寫入 `data.json`。
- `data.json` 有變先會 commit，commit 之後 GitHub Pages 自動重新發佈，唔使人手。
- 抓取或解析失敗（例如 WMOOV 改版或被擋）時 script 會以錯誤結束，舊 `data.json` 原封不動，頁面繼續顯示上次成功嘅場次，唔會變空白。
- `index.html` 每次開都即時讀 `data.json`，過咗嘅場次自動唔再顯示喺全部場次表同卡入面，下一場會有標記，滿座會灰咗而且冇買飛掣。

## 資料來源

- 場次：[WMOOV 香港電影場次](https://wmoov.com/movie/showtimes/74083)
- 買飛連結：各戲院官方售票頁（高先經 ticket.movie6.com、百老匯電影中心經 cinema.com.hk）
- 劇照：`still.jpg`，電影劇照，M+／高先電影有限公司提供
- 票價同座位情況以官方售票頁為準。
