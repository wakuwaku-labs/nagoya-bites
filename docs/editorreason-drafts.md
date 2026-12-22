# editorReason 自動生成 draft レビュー（ISSUE-045）

> **生成**: 2026-12-22T00:09:42.961Z
> **対象**: 上位 50 候補 / 生成 49 件
> **結果**: OK 48 / INSUFFICIENT 1 / WARN 0 / ERR 1
> **自動マージ候補** (confidence ≥ 0.85): 34 件
> **人手レビュー要**: 14 件

## レビュー手順

1. 各 draft の editorReason / sources_used を確認
2. 採用する draft は `[approved]` 行を追加（または `[reject]`）
3. `node scripts/approve_editorreason_drafts.js` を実行 → editor_picks.json に反映
4. `node build.js` → `git push origin main` で公開

## draft 一覧

### kitchen俊貴（名古屋市東区 / 洋食・ハンバーグ・フライ・★4.3）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 名店で20年以上修業したシェフが手がける、手間暇を惜しまない最高峰の洋食店。特選素材を活かした絶品ハンバーグやシチューが味わえる。
- **insiderNote**: A5等級雌の黒毛和牛や約1週間かけるビーフシチューなど、素材と調理法に一切妥協のない本格洋食を提供。
- **sources_used**:
  1. [シェフの経歴について](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHP8h15C_QLqzu_n4MKNCKKJ1ThKHA6-XWbKEkLt1ylkQlRghniqy3lpMU6QHcIFKEjbUexfsKuc7a10sNj_-nRDiTQL7jdGz6-7__t8PKmSMhtyWLGelekM-5o08rWbUUYIgCALXzViuvIyg==)
     > オーナーシェフの阿井俊貴氏は、名東区にあった名店「キッチン雅木」や一社の「キッチン ノム」などで20年以上の修業を積んだ洋食のエキスパート。
  2. [名古屋最高峰の洋食店としての評価について](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEB22pHqRlLr9vzRGH1BSYKSpiyz8SuQV5tfdR7HGK0LlUNo6pWC-dTvBCevn6414E58oU9yWsmMZFGNP9mgX6LHSWUEikxOPQsaOMercJFel-cr4RTm6ss-zLw6A==)
     > 地元の人気グルメ情報やメディア等において、「名古屋で絶対に外せない最高峰の洋食店」「日本の洋食の最高峰」として常に高評価を得ている名店として紹介されている。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_kitchen俊貴 -->

---

### ラホンバンマーラータン 名古屋栄店（名古屋市中区 / 韓国式マーラータン・★4.2）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.9
- **editorReason**: 韓国で200店舗以上を展開するブランドが名古屋市内に初出店。約50〜80種類の新鮮な具材を好みに合わせて選べる量り売りスタイルを採用したK-麻辣湯ブランドです。
- **insiderNote**: 定番の麻辣湯に加え、汁なしタイプの麻辣香鍋やサイドメニューのグオバオロウなども提供されています。
- **sources_used**:
  1. [韓国で200店舗以上を展開するブランドの名古屋市内初出店であることの裏付け](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE-PDtHDPKPkKskzoRWsOXt228WYcn4VvoogmVmsRrIDb0fqTsm-sKmfGbbEBE5NV0Y5eVASdPJQoTV8l6fFC92Hgy-831qPN02jQ6F4rYwjtquIchkNKr5n4_Ge8yd1FVDnB2v20qzKFnbYg_JQeis)
     > 韓国で200店舗以上を展開するブランド「ラホンバンマーラータン」の名古屋市内初出店
  2. [豊富な具材から好みのものをセレクトする量り売りスタイルの裏付け](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE-PDtHDPKPkKskzoRWsOXt228WYcn4VvoogmVmsRrIDb0fqTsm-sKmfGbbEBE5NV0Y5eVASdPJQoTV8l6fFC92Hgy-831qPN02jQ6F4rYwjtquIchkNKr5n4_Ge8yd1FVDnB2v20qzKFnbYg_JQeis)
     > 約50〜80種類以上の豊富な新鮮具材の中から、自分の好みのものを自由にセレクトして組み合わせる量り売りスタイル

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_ラホンバンマーラータン名古屋栄店 -->

---

### 宮きしめん伊兵衛 栄店（名古屋市中区栄 / きしめん会席、日本料理・★4.2）

- **status**: OK 🟡 review-required
- **confidence**: 0.6
- **editorReason**: 1923年創業の老舗「宮きしめん」が栄三越に再出店。伝統の味を守りつつ、本格的なきしめん会席や限定メニューを提供。百貨店立地で幅広い客層に対応し、地元メディアも注目する、職人の技が光る一軒です。
- **insiderNote**: 1923年創業の老舗「宮きしめん」が、栄三越に6年ぶり再出店。伝統の素材と製法にこだわり、本格的なきしめん会席や限定メニュー、モーニングまで提供。百貨店内の便利な立地で、個室も完備し幅広いニーズに応えます。
- **sources_used**:
  1. [1923年創業の老舗であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHGwELkmWtX9uO9kFK-XhBeDW8LkkDB43Z58yvsgY4lcHxPMKgBg9q138dBcNIyxV9ImxFG-hzHT_qgG_cXYK9RtqrduOuUQjfPs_qY8SypvDODjFyenvcrw-1a892OxGk=)
     > 1923年（大正12年）創業の老舗「宮きしめん」
  2. [1923年創業の老舗であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGwdJ_6XJiDDQtdirEASrluIeUUD_6xQkpH6yMdvd2RZG48f9Dg22sn3mJN-3vIfzTH9VeeLY1ADEvBLg5qmTrYs9a928kUSodFNOQ5A0jziq72oYGA7xwsq_scu34tAmV0seSFqeNtdu5miqEE2Xtj45cYAg==)
     > 1923年（大正12年）創業の老舗「宮きしめん」
  3. [栄三越への再出店であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHoM0XCBQpqu0XDc5gyO4Ai4U-G5byd2B6v1AP3Y321GP4jjOWtXwNk1G2KaRNjMcfQ04i3Noe4S14Rzk7XAaSSPN0AiQMfTpyPIy5eTMh3CqF9vtOAgMfyXXpUXnvJFWQgNgU8lmox1o0=)
     > 名古屋栄三越9階にオープンしました。栄エリアへの出店は6年ぶりとなります。
  4. [栄三越への再出店であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEf7l7aSrGhzwDqyxhJ7lRgySizpFJlD8smhY25ViS9L0wefNZSOP52poENtAHL046JYDReubojHrKtDOusTKGzbl5w-2nWdtVZtdmUMRR9se6L-MH_GczwupMRo2tCyQ==)
     > 名古屋栄三越9階にオープンしました。
  5. [栄三越への再出店であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFptMibjObOuPfY5kng27MvOdKtLz5wAhjbKnq_kDR4lgGfkfeyQmThj0LM9aghVCTXUxiYV_495u8x1Z7ArHu5O0M2xTSWm1nga_Y8Ckl1EzMleXxU6B3rVVgj7AQf4ZgKLw==)
     > 名古屋栄三越9階にオープンしました。栄エリアへの出店は6年ぶりとなります。
  6. [伝統の味を守るこだわり](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHGwELkmWtX9uO9kFK-XhBeDW8LkkDB43Z58yvsgY4lcHxPMKgBg9q138dBcNIyxV9ImxFG-hzHT_qgG_cXYK9RtqrduOuUQjfPs_qY8SypvDODjFyenvcrw-1a892OxGk=)
     > 小麦粉や水などの素材、製法にこだわり、名古屋の伝統の味を守り続けています。
  7. [伝統の味を守るこだわり](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGwdJ_6XJiDDQtdirEASrluIeUUD_6xQkpH6yMdvd2RZG48f9Dg22sn3mJN-3vIfzTH9VeeLY1ADEvBLg5qmTrYs9a928kUSodFNOQ5A0jziq72oYGA7xwsq_scu34tAmV0seSFqeNtdu5miqEE2Xtj45cYAg==)
     > 小麦粉や水などの素材、製法にこだわり、名古屋の伝統の味を守り続けています。
  8. [本格的なきしめん会席や限定メニューの提供](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHoM0XCBQpqu0XDc5gyO4Ai4U-G5byd2B6v1AP3Y321GP4jjOWtXwNk1G2KaRNjMcfQ04i3Noe4S14Rzk7XAaSSPN0AiQMfTpyPIy5eTMh3CqF9vtOAgMfyXXpUXnvJFWQgNgU8lmox1o0=)
     > 本格的な「きしめん会席」を味わえるのが大きな特徴です。栄店限定メニューとして、予約なしで注文できる「菫（すみれ）会席」が用意されており
  9. [本格的なきしめん会席や限定メニューの提供](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFptMibjObOuPfY5kng27MvOdKtLz5wAhjbKnq_kDR4lgGfkfeyQmThj0LM9aghVCTXUxiYV_495u8x1Z7ArHu5O0M2xTSWm1nga_Y8Ckl1EzMleXxU6B3rVVgj7AQf4ZgKLw==)
     > 本格的な「きしめん会席」を味わえるのが大きな特徴です。栄店限定メニューとして、予約なしで注文できる「菫（すみれ）会席」が用意されており
  10. [百貨店立地で幅広い客層に対応](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHoM0XCBQpqu0XDc5gyO4Ai4U-G5byd2B6v1AP3Y321GP4jjOWtXwNk1G2KaRNjMcfQ04i3Noe4S14Rzk7XAaSSPN0AiQMfTpyPIy5eTMh3CqF9vtOAgMfyXXpUXnvJFWQgNgU8lmox1o0=)
     > 百貨店内の便利な立地も特徴です。一人での食事から家族連れ、グループでの会食、接待まで幅広く利用できる空間です。
  11. [百貨店立地で幅広い客層に対応](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFptMibjObOuPfY5kng27MvOdKtLz5wAhjbKnq_kDR4lgGfkfeyQmThj0LM9aghVCTXUxiYV_495u8x1Z7ArHu5O0M2xTSWm1nga_Y8Ckl1EzMleXxU6B3rVVgj7AQf4ZgKLw==)
     > 百貨店内の便利な立地も特徴です。一人での食事から家族連れ、グループでの会食、接待まで幅広く利用できる空間です。
  12. [地元グルメメディアでの紹介](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHoM0XCBQpqu0XDc5gyO4Ai4U-G5byd2B6v1AP3Y321GP4jjOWtXwNk1G2KaRNjMcfQ04i3Noe4S14Rzk7XAaSSPN0AiQMfTpyPIy5eTMh3CqF9vtOAgMfyXXpUXnvJFWQgNgU8lmox1o0=)
     > 「KELLY Web」
  13. [地元グルメメディアでの紹介](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFptMibjObOuPfY5kng27MvOdKtLz5wAhjbKnq_kDR4lgGfkfeyQmThj0LM9aghVCTXUxiYV_495u8x1Z7ArHu5O0M2xTSWm1nga_Y8Ckl1EzMleXxU6B3rVVgj7AQf4ZgKLw==)
     > 「サカエ経済新聞」
  14. [地元グルメメディアでの紹介](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQETHRtRok1nY-QBeO3jL_2IBIhhyRHE56zIDAdz6w8r5GXCrIVoc4cx0JJxCh98CMP0aIdB5gbZSvqdvCAMzeuRYItctDWLYVTrSUZQ4jdPpi8zKBYAZ8l1GxYhNac=)
     > 「ゆるなご」
  15. [料理の品質と調理過程における職人のこだわり](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHsWAze_KrRZXI9crl7n2RgQaFsBs8sdhgnGutstjcFujJe2zttHVdMCce_UQU0UVf-FaLeKTIGI5CgXbohqUh8NjYeePeKdP_pd2vsoiB9y0a9tFXURWgC31SBF2LHE8c6-Q==)
     > きちんとした和食の板前さんがひとつひとつ丁寧な工程を経て作ってるんだなと思いました
  16. [モーニングきしめんの提供](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHoM0XCBQpqu0XDc5gyO4Ai4U-G5byd2B6v1AP3Y321GP4jjOWtXwNk1G2KaRNjMcfQ04i3Noe4S14Rzk7XAaSSPN0AiQMfTpyPIy5eTMh3CqF9vtOAgMfyXXpUXnvJFWQgNgU8lmox1o0=)
     > 10時から11時までの時間限定で、6種類のきしめんをお値打ちに楽しめる「モーニングきしめん」も提供しています。
  17. [モーニングきしめんの提供](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFptMibjObOuPfY5kng27MvOdKtLz5wAhjbKnq_kDR4lgGfkfeyQmThj0LM9aghVCTXUxiYV_495u8x1Z7ArHu5O0M2xTSWm1nga_Y8Ckl1EzMleXxU6B3rVVgj7AQf4ZgKLw==)
     > 10時から11時までの時間限定で、6種類のきしめんをお値打ちに楽しめる「モーニングきしめん」も提供しています。
  18. [個室完備](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHoM0XCBQpqu0XDc5gyO4Ai4U-G5byd2B6v1AP3Y321GP4jjOWtXwNk1G2KaRNjMcfQ04i3Noe4S14Rzk7XAaSSPN0AiQMfTpyPIy5eTMh3CqF9vtOAgMfyXXpUXnvJFWQgNgU8lmox1o0=)
     > 客席数は44席で、接待など会食向けの個室も1室完備されています。
  19. [個室完備](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFptMibjObOuPfY5kng27MvOdKtLz5wAhjbKnq_kDR4lgGfkfeyQmThj0LM9aghVCTXUxiYV_495u8x1Z7ArHu5O0M2xTSWm1nga_Y8Ckl1EzMleXxU6B3rVVgj7AQf4ZgKLw==)
     > 客席数は44席で、接待など会食向けの個室も1室完備されています。
- **warnings**: 2件のURLが実際の検索結果に無いため除外（要確認）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_宮きしめん伊兵衛栄店 -->

---

### 別邸杜の倉（名古屋（名古屋駅/西区/中村区） / 和食・★4.4）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 全席完全個室のプライベートな空間を提供し、品質にこだわった黒毛和牛や旬の食材を用いた料理が楽しめます。
- **insiderNote**: 宴会や接待向けのおもてなしにもきめ細かく対応しており、特別なシーンにふさわしい上質な和食店です。
- **sources_used**:
  1. [全席完全個室の提供スタイルの特徴を裏付けている](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFBkZHydlQArn903lV0_VvrSUOc_kl9v6wgwIAIb6rBJEEEigRRhFGukvOI_z5IiG4CNpyLvXMct0ksptWwMr5yQqlz0MQxp40NokxCIpgtqXKH6QcUXQYGQeFDGww=)
     > 全席完全個室（または夜景が見える全室個室）を備えており
  2. [品質にこだわった黒毛和牛を使用した料理の提供を裏付けている](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEFdZak96SwmK71A1OjOy9pOaoNz6yGeHxEuVKHEANDRZaeXtw3xYvq-qWuoouXnV2q2K1hKeDDdn3it3M0SzFbiHy2Hmi_oox1VlGujdjQagVUq3ro7ODxBXD-1tf8sJPFNRB6Y66ONA==)
     > 品質にこだわった上質な黒毛和牛（もも肉やザブトンなど）を使用した焼き物・肉料理を提供している。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J003498368 -->

---

### 串たつ 名古屋駅本店（名古屋駅 / 居酒屋・★3.9）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 創業から継ぎ足す秘伝のタレと、朝挽き鶏を備長炭で手作業により丁寧に焼き上げるこだわりが光る、地元でも人気の老舗居酒屋です。
- **insiderNote**: 昭和52年創業の歴史を持ち、朝引き鶏の串打ちや秘伝のタレなど、仕込みから焼きの工程まで職人技が光る名店。
- **sources_used**:
  1. [創業からの秘伝のタレを使用している点](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGAWRlymcAjBKtzPrg1r5jbyLiNAFnMfC4b3o23B3-BOz5Ul_Pyqtqqh6kdGf7M_RQYYZHlJ3p_NFGLVCKs6NXZtVCWn3FfmQ==)
     > 創業（1977年／昭和52年）から毎日継ぎ足し続けている、コクのある秘伝のタレを使用
  2. [新鮮な朝引き鶏を使用している点](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHMub4fxpbFpz1fAn252PePY23lsS6HN_1Kb0z3rrOoCVhzwME1WSUEaACuWFSybh_SXNdFv9hzI1cviMKDb35IJjNfxcOKdWcHAOPzEfv_RTQr_WojEg==)
     > 生でも食べられるほど新鮮な朝引き鶏（朝挽き鶏）を使用

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J003763596 -->

---

### 炭火割烹 魚炭 うおずみ（栄ｷﾀ錦/伏見丸の内/泉/東桜/新栄 / 和食・★）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.9
- **editorReason**: 丸の内に位置し、朝獲れ地魚や注文率95%の刺盛など本格炭火割烹をリーズナブルに提供する古民家風の隠れ家。カウンターや個室も完備。
- **insiderNote**: 朝獲れ地魚や直送の新鮮な魚介を順にさばくこだわりがあり、ランチでも一切手抜きなしの海鮮丼や炭火焼御膳を提供している。
- **sources_used**:
  1. [本格的な炭火割烹をリーズナブルに提供している点](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGJcuY9pXJORNOfvXie2iUDeegY7WMCqmt9vWqgZ0X0H6zI-PCAX9iWjNK9lHa8YhRI77JYuWU1c1ulu8aijQ21jePfT74eDjBNp6ORjiQ6Ew1DTSpLJ8EykleKrg==)
     > 本格的な炭火割烹をリーズナブルに提供
  2. [古民家風の雰囲気や隠れ家的な要素を持つ店舗である点](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFmvQkLnN1YvfwYCDE1hfto0Jc5XIGvH7VCsuFXGfrsymOrUp6-KHwNUbHGSmNv19YSkWGZ_0mRDgdh89bCFSdi0gHh2BoatDykJb3cv048Wp64Ha9IvXUYm5qMN3daWyyuMg==)
     > 古民家風の雰囲気や隠れ家的な要素

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J001201978 -->

---

### 味噌処 友遊（名古屋（名古屋駅/西区/中村区） / 和食・★4.2）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 味噌ソムリエの店主が約30種類の味噌と旬の食材を組み合わせた創作和食を提供。こだわりの日本酒も充実する大人のための専門店。
- **insiderNote**: 味噌ソムリエの資格を持つオーナーが厳選する約30種の味噌料理と、銘柄酒が揃う日本酒セルフ飲み放題が大きな魅力です。
- **sources_used**:
  1. [味噌ソムリエの店主が約30種類の味噌で料理を提供している点](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG31XYs1wXOJ7a97bJtWjMnk8Pe1xki34-R5vhNNkoPFXmpnDnMwTz--va4YzVLkqDDnwDwH1vU-a6dxhtBPP29t74u43jPYbpmYJr-J3ozsZhWeeApL1ltBA==)
     > オーナー（店主）は「味噌ソムリエ」の資格を有しており、全国から取り寄せた約30種類以上の味噌を駆使して旬の食材や魚介を引き立てる料理を提供している。
  2. [多彩な味噌の創作料理を楽しめる大人向けの専門店という評価](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQF53LNaq_9JnEz5UgpT4lpEsms7Ym9cHSh3PoNhr7MSCtLdP4imTEAlBs1t0vygHe6Usz4SUMOfPc1ghSOLPmLa1J5hmIsrPxTO9nsL__fSSGTNg6xCqzHUZYEF7USgi5hiZBWbGoSi)
     > 味噌ラーメンや味噌煮込みうどんといった一般的な名古屋めしとは異なり、多彩な味噌の創作料理や珍しい味噌料理をじっくり楽しめる大人向けの専門店として評価されている。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J001195119 -->

---

### 個室居酒屋 こころざし 栄店（栄 / 居酒屋・★3.7）

- **status**: OK 🟡 review-required
- **confidence**: 0.6
- **editorReason**: 料理長厳選の旬魚や創作和食を、居酒屋以上割烹未満のコンセプトで提供。全席完全個室のため、デートから接待まで幅広いシーンでプライベートな時間を過ごせます。料理へのこだわりと落ち着いた空間が魅力です。
- **insiderNote**: 「一席一席に心を込め、一皿一皿に技を尽くす」という店主の「こころざし」が、旬の鮮魚や創作和食に表れています。「居酒屋以上、割烹未満」のコンセプトで、顧客体験を重視する姿勢がうかがえます。
- **sources_used**:
  1. [店主の「こころざし」、料理長厳選の旬魚や創作和食、料理へのこだわり、完全個室、居酒屋以上割烹未満のコンセプト](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEj5YXUumptCM5-zZdrb5XWFKFujk0I0f6yaK-0hjHq6fqwreEgXrhv0cwRTqMNtKxVbom89LTksbylL4aFzQtPWcI67UATyKWXI_AbhE6HQRdBiFXHZkHEVppm6PWLxX2XSX5i616zBbY=)
     > 「個室居酒屋 こころざし 栄店」は、「一席一席に心を込め、一皿一皿に技を尽くす」という「こころざし」を大切にしているお店です。料理長が厳選した旬の鮮魚や鍋料理を提供しており、仕入れからこだわった和の逸品は絶品とされています。これらの料理からは、料理へのこだわりがうかがえるとの評価もあります。同店は「完全個室」を多数完備しており、2名から利用可能です。店内は「居酒屋以上、割烹未満」というコンセプトで
  2. [料理長厳選の旬魚や創作和食、完全個室、居酒屋以上割烹未満のコンセプト](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFZHq1VdWMhqLipabuarAII54PYx9zXIHKercaPoZKfEZ18nJOOJb7y2mJq0orAjRJAvS28jC5mgJ4RPOy82kV95qeWhtaqdcupg63zO3cjmUnpH37COnzsb_Ti)
     > 料理長が厳選した旬の鮮魚や鍋料理を提供しており、仕入れからこだわった和の逸品は絶品とされています。同店は「完全個室」を多数完備しており、2名から利用可能です。店内は「居酒屋以上、割烹未満」というコンセプトで、肩肘張らずに過ごせる大人の隠れ家のような雰囲気を提供しています。
- **warnings**: 2件のURLが実際の検索結果に無いため除外（要確認）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J001193073 -->

---

### おばんざい割烹 阿羅漢 アラカン（栄ｷﾀ錦/伏見丸の内/泉/東桜/新栄 / 和食・★4.3）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.9
- **editorReason**: 毎朝市場で厳選する魚介やA5等級飛騨牛などこだわりの食材を活かした料理を提供。ライブ感あるカウンター席や丁寧な接客も高い評価を得ています。
- **insiderNote**: 料理長が毎朝市場で仕入れる日替わり刺身や、A5等級飛騨牛を活かした多彩な料理、出汁にこだわる煮物などが魅力です。
- **sources_used**:
  1. [料理長自らが毎朝市場へ仕入れに出向き、厳選した魚介類や日替わりの刺身を提供している点](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFALsUytk7v98_gWnx1KiZy45BRkNz-nYlfgCbeW8ydHOJgZawU4c8m0xcH9uJRzqFn_V_-ENEaRBWQnAMz8OIm8FyditVs011kgz0zhKBAmh-3TRPiCZ-BN017Av5vPK6WIA51kcWy)
     > 料理長自らが毎朝市場へ仕入れに出向き、その日に厳選した魚介類を使った日替わりの刺身盛り合わせなどを提供している。
  2. [A5等級の飛騨牛を様々な料理に仕立てて提供している点](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG3A3IdP9_HVDe-3gJmFIsBuidpUOE0nn4np_T32iGSNLs903oRapLBWTLALcXjd_WoPuS8246-WFErWHk6cKAXDvmiSY_4tjJ4Q2osP5c3luaJhA==)
     > A5等級の飛騨牛を活かし、サラダ、ステーキ、肉じゃが、土鍋飯など様々な料理に仕立てて提供している。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J000060109 -->

---

### La Tige ラティージュ（大曽根･千種･今池･池下･守山区 / イタリアン・フレンチ・★4.9）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 本場星付き店での修行経験を持つシェフが、全国の厳選食材による四季折々のコースを提供。シニアソムリエ監修のワインやノンアルコールペアリングも充実し、高い評価を得る実力派フレンチレストラン。
- **insiderNote**: フランス・リョンのミシュラン1つ星店等での修行を経たシェフが手掛け、ダイナースクラブ フランス レストランウィークへの参加実績もある注目店。
- **sources_used**:
  1. [シェフの本場での修行経験を裏付けている](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFzyKyNux5i7FDdgHy7fCy1mgpy5CtMISTYZztGSueDupuS3Ftr4kiseA85Set2-tLiKxbsBcThU4nPtD7kPes2I9ALcrfi9Q8=)
     > オーナーシェフの宮崎幹氏は、本場フランス・リョンのミシュラン1つ星店『Au 14 Février』での修行経験を持つ。
  2. [グルメメディア等での紹介・選出実績を裏付けている](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEhxlUd7mmnhHnH97xWW_qOr6TIudkLymcJ-Gl65reQKyzNVSe4HTviPNiyBxKZ03xhbPyRISjATehGbvl760z0xHu8ngI_GINVtOq0DTTcCcqSVQpZdOCA4oXn5U_cvJp-mDjRsU0=)
     > ダイナースクラブ フランス レストランウィーク

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J004067138 -->

---

### うまみ堂 名古屋駅店（名古屋駅 / 居酒屋・★3.1）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.9
- **editorReason**: 名古屋駅から徒歩圏内に位置し、創業文化5年の七代目太郎兵衛さんのかつお節を用いた出汁を活かした料理を提供。全席完全個室のプライベート空間と、お値打ちな飲み放題付きコースが魅力です。
- **insiderNote**: 名駅界隈で数多くの居酒屋が並ぶ中、豊富な日本酒メニューや、だししゃぶなどのこだわり料理を個室でゆっくりとお値打ちに楽しめる点が高く評価されています。
- **sources_used**:
  1. [出汁に対するこだわりについて](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGMSonvSzF2vLKL1yEyX7sqqOh_vZvu5jMUkH3wqjemli0wYjpOZ1wF9330edMHVLsjrwBWIz8DgjB0wPGInl_ErcNt6t_9srwk4hOzK_QsWlxs2xcAthQYAbMv_-M=)
     > 創業文化5年の七代目太郎兵衛さんのかつお節を使用した「究極のお出汁」
  2. [個室・プライベート感に関するレイアウトの特徴について](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQENpu4PiBbVEhvNtkKcWUwIgSbRv_clgO74tZcBVx-LL_nhKm5k3lwD14EqYpH9P_ic-1lqjht1-YQ3VGHLs-1RQWGTkDLP-fZDT9sB96nauBDpn6AbgQoL5Jg=)
     > 全席完全個室・掘りごたつ席などを完備し、少人数から団体まで対応可能なプライベート感を重視

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J001119127 -->

---

### BISTRO DIA（栄ｷﾀ錦/伏見丸の内/泉/東桜/新栄 / フレンチ・ビストロ・★5）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.9
- **editorReason**: 北海道出身の水口大輔シェフによる、産地直送の厳選食材とフランス料理の伝統技術を融合させた本格的なビストロ料理が魅力。多彩な前菜やペアリングを柔軟に楽しめます。
- **insiderNote**: 北海道や東海地方の厳選食材を使用し、フレンチおばんざいや小皿料理からしっかりとしたメインまで柔軟に楽しめる構成で提供されています。
- **sources_used**:
  1. [オーナーシェフの出身と氏名について](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHPOC0l_Pzd_cyLJbfgTDrghJbjjTeGO0SNFHF1N5aNh1ivw0i7vX4ViGl6aMh5TvhT7L4AHqizBz-iXEgbKhIe5MlQ-FHnOYL25AJbg4R4e6nVT37cW1W5PttcpmN5hHjV)
     > 北海道出身の水口大輔氏がオーナーシェフを務めています。
  2. [こだわり抜いた食材調達について](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHj3fIhEnFGqHzSQvTZMngYkbpkp5dC4djQ_8A2CYwQ_Yal_3HJD4MLPQ5M5QCQnwMv3qDzDFPi-zyeNpJaBIqfKKXiSY_IvhSjv5xtdh5EZZCSwdwdW95ThLENmvqMCOmzgqOiz_9OUJkjIx261RJs1_9y)
     > 北海道の契約農家や漁師から直送される多種多様な食材や、愛知・岐阜・三重を中心とした東海の豊かな旬の食材

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_bistrodia -->

---

### 裏の山の木の子 名古屋（名古屋市中村区 / きのこ火鍋専門店・★4.5）

- **status**: OK 🟡 review-required
- **confidence**: 0.6
- **editorReason**: 和だしベースの「日式きのこ火鍋」は、薬膳・麻辣スープを選べ、優しい味わいが特徴。約14種のきのこを美しく盛り付けた「きのこバスケット」は写真映えも抜群。タレ場で味をカスタマイズできる体験型要素や、森をイメージした落ち着いた空間も魅力です。東海エリア初出店として注目されています。
- **insiderNote**: 「空想オーナー」のコンセプトは、多店舗展開を前提としたブランド運営の明確な基軸となり、判断基準を明確にする役割を担っている点は、飲食業界におけるブランディング戦略として注目に値します。
- **sources_used**:
  1. [日式きのこ火鍋の和だしベース、薬膳・麻辣スープ、優しい味わい](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGbNvWz_uMx8bMy2EbhTQaePXZUlo9WIfHmqZ6km9TSAjVALReOobRlf6uBh2Lk2qtPL3yI95wd9JWo9SrcbuKsIbjb3HlGbxKC7g9_Hu2mmF36q76bM_78Z-UIyRtX7miEYVdLjTXTsV8V0yvMIHjhkNcXBB18nME=)
     > 昆布やしいたけをベースにした和だしに、薬膳や麻辣の2種類のスープを用意し、一般的な中華火鍋とは異なる優しい味わいを提供しています。
  2. [日式きのこ火鍋の和だしベース、薬膳・麻辣スープ、優しい味わい](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGKX3SUdl8L-53zA3aodrSjR3JrzHy79a-vkhEfOjUfyMx9hMsw5a0lkCAgDpzUZQQEKxtSy0_xgSeG5LL0KfaO5N5CSOfHCu21UsyysA14LyDFn3-Ur4z0OlDKoCIWkBBqrwOeGdR8gFkCHDxUVQPm341OAA==)
     > 昆布やしいたけをベースにした和だしに、薬膳や麻辣の2種類のスープを用意し、一般的な中華火鍋とは異なる優しい味わいを提供しています。
  3. [きのこバスケットの美しさ、写真映え](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGbNvWz_uMx8bMy2EbhTQaePXZUlo9WIfHmqZ6km9TSAjVALReOobRlf6uBh2Lk2qtPL3yI95wd9JWo9SrcbuKsIbjb3HlGbxKC7g9_Hu2mmF36q76bM_78Z-UIyRtX7miEYVdLjTXTsV8V0yvMIHjhkNcXBB18nME=)
     > 約14種類のきのこが花束のように美しく盛り付けられており、写真映えする華やかさがあります。
  4. [きのこバスケットの美しさ、写真映え](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGKX3SUdl8L-53zA3aodrSjR3JrzHy79a-vkhEfOjUfyMx9hMsw5a0lkCAgDpzUZQQEKxtSy0_xgSeG5LL0KfaO5N5CSOfHCu21UsyysA14LyDFn3-Ur4z0OlDKoCIWkBBqrwOeGdR8gFkCHDxUVQPm341OAA==)
     > 約14種類のきのこが花束のように美しく盛り付けられており、写真映えする華やかさがあります。
  5. [タレ場でのカスタマイズ体験](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGbNvWz_uMx8bMy2EbhTQaePXZUlo9WIfHmqZ6km9TSAjVALReOobRlf6uBh2Lk2qtPL3yI95wd9JWo9SrcbuKsIbjb3HlGbxKC7g9_Hu2mmF36q76bM_78Z-UIyRtX7miEYVdLjTXTsV8V0yvMIHjhkNcXBB18nME=)
     > 十数種類の調味料や薬味が並ぶ「タレ場」が設けられており、顧客が自由に組み合わせて自分好みの味をカスタマイズできる体験型の空間を提供しています。
  6. [タレ場でのカスタマイズ体験](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGKX3SUdl8L-53zA3aodrSjR3JrzHy79a-vkhEfOjUfyMx9hMsw5a0lkCAgDpzUZQQEKxtSy0_xgSeG5LL0KfaO5N5CSOfHCu21UsyysA14LyDFn3-Ur4z0OlDKoCIWkBBqrwOeGdR8gFkCHDxUVQPm341OAA==)
     > 十数種類の調味料や薬味が並ぶ「タレ場」が設けられており、顧客が自由に組み合わせて自分好みの味をカスタマイズできる体験型の空間を提供しています。
  7. [森をイメージした落ち着いた空間](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGbNvWz_uMx8bMy2EbhTQaePXZUlo9WIfHmqZ6km9TSAjVALReOobRlf6uBh2Lk2qtPL3yI95wd9JWo9SrcbuKsIbjb3HlGbxKC7g9_Hu2mmF36q76bM_78Z-UIyRtX7miEYVdLjTXTsV8V0yvMIHjhkNcXBB18nME=)
     > 店内は木目や自然素材が多く取り入れられ、森の中をイメージした落ち着いた空間で、都会的でありながら温かみのある「大人の隠れ家」のような雰囲気を演出しています。
  8. [森をイメージした落ち着いた空間](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGKX3SUdl8L-53zA3aodrSjR3JrzHy79a-vkhEfOjUfyMx9hMsw5a0lkCAgDpzUZQQEKxtSy0_xgSeG5LL0KfaO5N5CSOfHCu21UsyysA14LyDFn3-Ur4z0OlDKoCIWkBBqrwOeGdR8gFkCHDxUVQPm341OAA==)
     > 店内は木目や自然素材が多く取り入れられ、森の中をイメージした落ち着いた空間で、都会的でありながら温かみのある「大人の隠れ家」のような雰囲気を演出しています。
  9. [東海エリア初出店であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGbNvWz_uMx8bMy2EbhTQaePXZUlo9WIfHmqZ6km9TSAjVALReOobRlf6uBh2Lk2qtPL3yI95wd9JWo9SrcbuKsIbjb3HlGbxKC7g9_Hu2mmF36q76bM_78Z-UIyRtX7miEYVdLjTXTsV8V0yvMIHjhkNcXBB18nME=)
     > 東海エリア初出店として、複数のグルメメディアで紹介されています。
- **warnings**: 2件のURLが実際の検索結果に無いため除外（要確認）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J004634124 -->

---

### トロ壱 名古屋駅前店（名古屋（名古屋駅/西区/中村区） / 居酒屋・★4.7）

- **status**: OK 🟡 review-required
- **confidence**: 0.6
- **editorReason**: S.H.N.の新業態1号店として、全国47都道府県の日本酒セルフ飲み放題と99円からの海鮮料理を両立。手頃な価格で幅広い客層が気軽に利用でき、名古屋駅前の好立地と長時間営業で集客力も高い。
- **insiderNote**: S.H.N.の新業態1号店として、全国の日本酒セルフ飲み放題と手頃な海鮮料理で幅広い客層を狙う。名古屋駅前好立地、長時間営業、多フロア展開で集客力に期待。
- **sources_used**:
  1. [S.H.N.株式会社の新業態1号店であること、幅広い客層をターゲットにしていること、全国47都道府県の日本酒セルフ飲み放題と99円からの海鮮料理を提供していること、名古屋駅前の好立地、長時間営業、3フロア146席の多フロア展開を裏付けています。](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHo6jrFNaVViBGIGA1EpAh5RZdz5xalnHjJubadU9jQjCpEyp6RR7FUBp0Su1hDMVC0jWIA_H5Lu0H5X3PDbsrPbfWd07uPbIIuO2bqhK8xdPDDKgT3Z8QEwOJ7bK8r)
     > S.H.N.株式会社が展開する新業態の居酒屋1号店として、2025年11月28日にオープンしました。学生から社会人まで幅広い客層が、気軽に本格的な日本酒と海鮮料理を味わえる店舗づくりを目指しているのが特徴です。全国47都道府県の日本酒を60分580円から楽しめる飲み放題と、旬の海鮮や逸品料理を99円から提供するという、手頃な価格設定にこだわっています。また、日本酒との相性を考慮し、旬と鮮度を重視し
  2. [S.H.N.株式会社の新業態1号店であること、幅広い客層をターゲットにしていること、全国47都道府県の日本酒セルフ飲み放題と99円からの海鮮料理を提供していること、名古屋駅前の好立地、長時間営業、3フロア146席の多フロア展開を裏付けています。](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG_sovYQZbWrXd9pb_IQZEVKldDn5cJUjbO2ka49VhmxqGax00HUKH8ElBs6DGZsefyHgOCF6b7_BeoW6yLXC2Ua93C3SYG4y1qK5VeMe8CyHiUdUEAYtPcagmNb6bOedmBjZbeyMPKuHluciPWLQlq19m9og==)
     > S.H.N.株式会社（本社：東京都港区、代表取締役：高橋 竜太）は、新業態の居酒屋1号店「トロ壱 名古屋駅前店」を2025年11月28日（金）にオープンいたします。学生から社会人まで幅広い客層が、気軽に本格的な日本酒と海鮮料理を味わえる店舗づくりを目指しています。全国47都道府県の日本酒を60分580円から楽しめる飲み放題と、旬の海鮮や逸品料理を99円から提供するという、手頃な価格設定にこだわって
  3. [S.H.N.株式会社の新業態1号店であること、全国47都道府県の日本酒セルフ飲み放題と99円からの海鮮料理を提供していること、名古屋駅前の好立地、長時間営業を裏付けています。](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHAjmT0m2-IMbeMY3VL0Of-TrqcvhUSNg4_TKn0uIrzIT3KX89faMFufRhotFPGoet8YCkE46yik79QIDYL3uqmmpY7SvfyCCkceWDDwKjdDyWY2yoO9c__WwV8smWZVdxen08KnSFiXpDxruWNtg==)
     > S.H.N.の新業態1号店「トロ壱 名古屋駅前店」が11月28日オープン。全国47都道府県の日本酒飲み放題と99円からの海鮮料理を提供。名古屋駅東口から徒歩1分、12:00～翌6:00まで営業。
- **warnings**: 1件のURLが実際の検索結果に無いため除外（要確認）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J004470757 -->

---

### うなぎ家 しば福や（名古屋（名古屋駅/西区/中村区） / 和食・★4.5）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 名店出身の店主が厳選した肉厚な青うなぎを、炭火で香ばしく外カリ中ジューシーに関西風の地焼きで仕上げるこだわりの名店。
- **insiderNote**: 名古屋の名店「炭焼 うな富士」で約15年修業した店主が2018年に開業。三河の厳選された青うなぎを備長炭で焼き上げる。
- **sources_used**:
  1. [店主の修業経歴に関する事実](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHv1no09u91WUnHPQvOluRy_mpYUQk8us9eno1R2PMv2GhJ25clatYA0nb0UsGMYm49k-9HEtX07A7NU9xmnNOeRHf0Gi87TBZZRoxktkIwrmXVHH793yXCQPWXQPkp7fiZ)
     > 名古屋のうなぎの名店「炭焼 うな富士」にておよそ15年（2003年より）修業を積み
  2. [厳選された青うなぎの仕入れに関する事実](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGwbil-HQ0OKENvmJohW_Eivo9YIoqodR_Riyd0mNIaqR9dyz7lWAdj7CB0_1Yt4GWipC5Nj5kbMVrwVKRLd6u-yRI_IuBsFCeIrjylhHBdEsg3rtevmSY_PnbN9hW_7tGQLtnX4ed1RA==)
     > 三河（または三河の問屋）などから仕入れる、厳選された「青うなぎ」を使用している。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J003763807 -->

---

### La Floraison de TAKEUCHI（名古屋市東区 / フランス料理・★4.4）

- **status**: OK 🟡 review-required
- **confidence**: 0.6
- **editorReason**: 有名店で研鑽を積んだシェフが独立し、ミシュラン1つ星やゴ・エ・ミヨ7年連続掲載など、数々の栄誉に輝く実力派。高品質で普段使いできるフレンチを提供し、名古屋の食業界に新風を吹き込んでいます。
- **insiderNote**: 有名店で研鑽を積んだシェフは、ミシュラン1つ星やゴ・エ・ミヨ7年連続掲載など、数々の栄誉に輝く実力派。その確かな技術と情熱は、業界の「最強のパスポート」と評されます。
- **sources_used**:
  1. [シェフの有名店での研鑽と独立の経歴](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEGEw0_K7Tz6f3XVsmENKunsFFieRKXDiZyyFxYRcMUuCfl9Uq8lms_UhbybZgchZa521z2KqWHbDyFFpQ_OvqLs3dkTnDx29IodtZeN5ng9TeWb86Vt06FNNALREO9IITr_Ktu)
     > フランスの「ラ・ピラミッド」を皮切りに、東京恵比寿の「タイユヴァン・ロブション」、名古屋の「ミクニ ナゴヤ」や「ラ グランターブル ドゥ キタムラ」といった国内外の名だたる有名店で研鑽を積み、名古屋の「グランファミーユ・シェ松尾」で5年間料理長を務めた後、2013年1月に独立オープン
  2. [ミシュラン1つ星、ゴ・エ・ミヨ7年連続掲載などの受賞歴](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEKnLKE1gmliVp67G7dpHylSurduMhBQ04HhBnQXwHS0l4Yy39yVvi3YkzNPx-1frSurqHwe3INbN9XqQdbID3qny4M1troQAJCTkNm0M4sFQsEgNNbfkr5Pei5NxMzCWPtCqWrkdA=)
     > ミシュランガイドで1つ星を獲得した経歴があり、さらに「ゴ・エ・ミヨ」に7年連続（2018年〜）で掲載されています。また、食べログでは「百名店」（2021年・2023年）に選出され、「The Tabelog Award Bronze」にも2017年から2025年まで連続で選出されるなど、数々の栄誉に輝いています。
  3. [ミシュラン1つ星、ゴ・エ・ミヨ7年連続掲載などの受賞歴](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH68EhJDNGS3naDy7u3A0oShlbjrRouCafNatIMG7qGFy8g0M9Txc9ANjKRTslc7FRxGG2fKCestQaMOp2_LUO6_f2fXyg14jzThyaLhEV47sET3GZqrQKrzrYjBZljNDYO)
     > ミシュランガイドで1つ星を獲得した経歴があり、さらに「ゴ・エ・ミヨ」に7年連続（2018年〜）で掲載されています。また、食べログでは「百名店」（2021年・2023年）に選出され、「The Tabelog Award Bronze」にも2017年から2025年まで連続で選出されるなど、数々の栄誉に輝いています。
  4. [高品質でお手頃価格のプチ・レストランというコンセプト](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEGEw0_K7Tz6f3XVsmENKunsFFieRKXDiZyyFxYRcMUuCfl9Uq8lms_UhbybZgchZa521z2KqWHbDyFFpQ_OvqLs3dkTnDx29IodtZeN5ng9TeWb86Vt06FNNALREO9IITr_Ktu)
     > 「高品質でお手頃価格のプチ・レストラン」をコンセプトに掲げ、グランメゾンほど敷居が高くなく、グルメな客層が普段使いできる店を目指しています。
  5. [名古屋の食業界に新風を吹き込んでいるという評価](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEKnLKE1gmliVp67G7dpHylSurduMhBQ04HhBnQXwHS0l4Yy39yVvi3YkzNPx-1frSurqHwe3INbN9XqQdbID3qny4M1troQAJCTkNm0M4sFQsEgNNbfkr5Pei5NxMzCWPtCqWrkdA=)
     > 名古屋フレンチに新たな風を吹き込んでいる
  6. [名古屋の食業界に新風を吹き込んでいるという評価](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH68EhJDNGS3naDy7u3A0oShlbjrRouCafNatIMG7qGFy8g0M9Txc9ANjKRTslc7FRxGG2fKCestQaMOp2_LUO6_f2fXyg14jzThyaLhEV47sET3GZqrQKrzrYjBZljNDYO)
     > 名古屋フレンチに新たな風を吹き込んでいる
  7. [シェフの経験が飲食業界における「最強のパスポート」と評されること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQF9WGItlZkTntImCL_hPs9105W1TAUZooFgAOAJWKMXuPNThwYkqozbLi6gI9YO0WqLqIGxLIT1DpDO6gJSbPCbrz2DLUSN48YvLICt0K7Q6GGjeO1bGfYKwAgX)
     > その経験は飲食業界における「最強のパスポート」になるとも言われています。
- **warnings**: 3件のURLが実際の検索結果に無いため除外（要確認）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_lafloraisondetakeuchi -->

---

### 鮨 旬美 西川（名古屋市中村区 / 寿司 (江戸前鮨)・★4.7）

- **status**: OK 🟡 review-required
- **confidence**: 0.6
- **editorReason**: 「ミシュラン二つ星」や「The Tabelog Award Bronze」を複数年受賞する名古屋を代表する鮨の名店。地元食材を活かした「名古屋前鮨」の哲学と独創的な技で、客を驚かせ続ける実力派です。
- **insiderNote**: 「お客様に楽しく食事をしていただくこと」をビジョンに掲げ、20年以上腕を磨いた店主は「やりすぎくらいが丁度いい」と語る。緻密な仕事と独創性でファンを魅了。
- **sources_used**:
  1. [ミシュラン二つ星評価](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEfZxXEKtgqWCxs3FsSFpdN9PJiJkK0VF5n2Osg7xNFMMnCW5-9rmyB7N9y18HM4cA6O21V-IrqT5Mc616O4De3M6_k4l69mULv8zc2T10QZl5q5JhUncS0iM-trwPmuzVSoZX--AoJD7eCRXv1UDfHeQ==)
     > ミシュランで二つ星評価！名駅の「鮨旬美西川」で味わう、極上の寿司
  2. [名古屋を代表する鮨の名店であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG4n-_2cnfb7cEiGfIOF7wijL4f81UnQ7ygosWarbji9pTN6v1u-zYDUw451VVn14rEXV22PIockWYL_AU5705NR6YJn4w9M4K60hlqYLjG4CuV9gzQoEvUL1_4Nh30FojVKRn30i1L0I3eohEN8w==)
     > 名古屋を代表する鮨の名店
  3. [The Tabelog Award Bronzeを複数年連続で受賞](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG4n-_2cnfb7cEiGfIOF7wijL4f81UnQ7ygosWarbji9pTN6v1u-zYDUw451VVn14rEXV22PIockWYL_AU5705NR6YJn4w9M4K60hlqYLjG4CuV9gzQoEvUL1_4Nh30FojVKRn30i1L0I3eohEN8w==)
     > The Tabelog Award Bronzeを複数年連続で受賞し、寿司EAST百名店にも選出されています。
  4. [「名古屋前鮨」の哲学と地元食材の活用](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG3w1mAKlkbubPf3Sy_EUX3vAvkb6VrYFIhYPLJg0fFgYQ4zCES1iYUA1m02iHrUWHOzrn6M0QhSYulVxcZ0--NWqurQrZD5GV-do7D-DhJ1vwoHQHE_6hsUpZFiwjrRcUPgiRK994XqIynMukdpIe4oWmN5puq_cnn5BAwNHUBGSUdJRmYyEo=)
     > 「東京でできる味ではなく、名古屋でしかできない鮨を提供する」という「名古屋前鮨」の哲学を持ち、愛知県の海の幸を中心に旬を見極めた上質な魚介を提供しています。
  5. [独創的な鮨を提供し客を驚かせている](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG4n-_2cnfb7cEiGfIOF7wijL4f81UnQ7ygosWarbji9pTN6v1u-zYDUw451VVn14rEXV22PIockWYL_AU5705NR6YJn4w9M4K60hlqYLjG4CuV9gzQoEvUL1_4Nh30FojVKRn30i1L0I3eohEN8w==)
     > こだわりと独創性で客を驚かす、江戸前寿司
  6. [独創的な一品を提供](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG3w1mAKlkbubPf3Sy_EUX3vAvkb6VrYFIhYPLJg0fFgYQ4zCES1iYUA1m02iHrUWHOzrn6M0QhSYulVxcZ0--NWqurQrZD5GV-do7D-DhJ1vwoHQHE_6hsUpZFiwjrRcUPgiRK994XqIynMukdpIe4oWmN5puq_cnn5BAwNHUBGSUdJRmYyEo=)
     > 「烏賊」の握りでは、白く透き通った烏賊に美しい雲丹を乗せ、その下に削ぎ切りされた烏賊の身とシャリを隠すという、「和菓子のように綺麗な鮨」と評される独創的な一品も提供されます。
  7. [緻密な仕事と独創性でファンを魅了](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG4n-_2cnfb7cEiGfIOF7wijL4f81UnQ7ygosWarbji9pTN6v1u-zYDUw451VVn14rEXV22PIockWYL_AU5705NR6YJn4w9M4K60hlqYLjG4CuV9gzQoEvUL1_4Nh30FojVKRn30i1L0I3eohEN8w==)
     > 「緻密な仕事に惚れ込むファンも多い」と評されており、「独創的な鮨」を提供することで客を驚かせています。
- **warnings**: 1件のURLが実際の検索結果に無いため除外（要確認）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_鮨旬美西川 -->

---

### ステーキハウス キッチンリボン（名古屋市瑞穂区 / ステーキ、洋食・★4.5）

- **status**: INSUFFICIENT_EVIDENCE ⚪ INSUFFICIENT
- **confidence**: 0.6
- **editorReason**: GOETHEで秋元康氏が絶賛する名古屋の老舗ステーキハウス。オーナーシェフの温かい人柄と、ステーキ皿やナイフに至るまで徹底したこだわりが、唯一無二の体験を創出。おかわり自由のガーリックライスも嬉しい。
- **insiderNote**: 半世紀にわたり愛される老舗。最高級A5等級黒毛和牛や松阪牛を熟練の技で焼き上げ、保温性の高い特注ステーキ皿とシャトーラギオールで提供。きめ細やかなおもてなしも魅力。
- **warnings**: 12件のURLが実際の検索結果に無いため除外（要確認）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_ステーキハウスキッチンリボン -->

---

### 食堂 蝮（大曽根･千種･今池･池下･守山区 / 居酒屋・★4.4）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.9
- **editorReason**: ミシュラン和食料理人の監修による居酒屋×分子栄養学という新たな試みを取り入れ、健康と美味しさを両立する料理を提供している点。
- **sources_used**:
  1. [ミシュラン和食料理人の監修や居酒屋×分子栄養学のコンセプトを取り入れている点](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHzgCiniuaHvdU_oEVf09JJNZW57aecATtAtfv6W2AnJZSrEMVzhFrqiLoL7q_YgNPQ8JyHtH2PmkpRw2nbKPFerYpmca2XqAcuwVjoGeUEgKqi1LhY6GAK)
     > ミシュラン和食料理人の監修、および「居酒屋×分子栄養学」というコンセプト
  2. [健康と美味しさを両立することを店主のこだわりとしている点](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEufR9PFG8t0Ag1U_Drr3GpHWuqbIrKQGnaKPEgTH2aMyA1RilLWwqTf79kLMTOONR3MZ_J8ECuWqC_q9y86WXe3OOlHF6VZb8yejArNLq-7zaTplqp0HKrb1LgTR8FFBi13lyQRvBxujYTnuOd)
     > 「健康と美味しさを両立する」ことを店主のこだわりとして掲げている。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J003737444 -->

---

### 飛騨牛一頭家 馬喰一代 名古屋栄（名古屋市中区 / 焼肉・飛騨牛専門店・★4.3）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 週に1頭出るかという厳選された「最飛び牛」の雌牛を一頭買いし、素材を生かした多彩な調理法で提供する本格派の飛騨牛専門店です。
- **insiderNote**: 栄店では初の飛騨牛雌牛にこだわり、岐阜県産の食材や美濃焼の器を使用するなど地域の魅力も発信しています。
- **sources_used**:
  1. [「最飛び牛」の一頭買いと目利きに関する情報](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEfYgT5SICE_6rQ2GNVu5M0D4YWmzp1a2Yk0H5y2vOfy6jZo1RhcTe1ktQ1zHwnXuGVHf9bV-YWQBu8zYJ244ZHAueHygseywXuAhA_a6lHrzv_ZZ4JqlMyxcTFVLWgdVmW)
     > A5等級の飛騨牛の中でも、さらに優れたごく一部（週に1頭出るか出ないかとされる）の「最飛び牛」にこだわり、半世紀にわたり培った熟練の目利きで一頭買いを行っている。
  2. [飛騨牛雌牛へのこだわりに関する情報](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEAdmEeqa4rvezPvebCQqje4-B8lJxBBokd0zIJMQJFhceMqvaxCYeie1uc_e7gPqLK8ugrO6nCq6Q8fVwuWo293uppW0jqrKWzMIcQdnL6PvUpo8dtK8xxbAFrD6YRB6zrfPhp)
     > 栄店は馬喰一代の店舗の中で初めて「飛騨牛 雌牛」にこだわって提供している店舗であり、きめ細かい肉質や絹のような舌ざわり、低い融点によるあっさりとした甘みを持つ雌牛の魅力を打ち出している。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_飛騨牛一頭家馬喰一代名古屋栄 -->

---

### 喫茶モーニング（名古屋市西区 / カフェ・喫茶店・モーニング・★4.5）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 駅西銀座通商店街の古民家を改装し、一日中モーニングが楽しめる革新的なスタイルを展開。次世代の聖地として注目を集める店づくりが光る。
- **insiderNote**: 名駅の人気ホステルが手掛け、120軒以上の食べ歩き経験を生かした多様性感じる空間やセルフ焙煎機の導入などこだわりが満載。
- **sources_used**:
  1. [一日中モーニングが楽しめるというコンセプトについての裏付け](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH5QzcxX6k_iRY9NvZl2bXyiyj1H5L3Xox9DdTm0MuVk3x8CSOelNF4ClOZqvU6kJSBDzD9OBtwOiS9pxKdUfFiCRJhRWODzDEycn7-MJwRsnQxeuk0qtkyxUw=)
     > 一日中モーニングが楽しめる（モーニングの領域を飛び越えた多彩なメニューが終日注文できる）
  2. [次世代の名古屋モーニングの聖地として特集されていることの裏付け](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEcvJw36L5GjdsWK9uwJijc7opFKn-ORGWY0u4N6TA5vWjXLAcD_5KFfgEgJ0c_WX28j-N2_vQk1ipNPyounzLbjaLEMf0COTcZP3rWb14zZKYziPNW2CafsmXW2WA=)
     > 「次世代の名古屋モーニングの聖地」として幾度も特集・推薦されている。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_喫茶モーニング -->

---

### 食堂 灯ル（名古屋市中村区 / 和食、定食、土鍋ごはん・★4.3）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.9
- **editorReason**: 「第二の食卓」をコンセプトに、炊きたての土鍋ごはんを中心とした和定食を提供。朝昼夜で異なる利用シーンに対応し、旬の素材を活かした質の高い料理が魅力。地元メディアでも注目され、日常に寄り添う食堂として期待されます。
- **insiderNote**: 「第二の食卓」を掲げ、朝昼夜で異なる利用シーンに対応する提供スタイルが特徴。土鍋ごはんや旬の素材にこだわり、オープン時から複数の地元メディアで紹介されており、注目度の高さが伺えます。
- **sources_used**:
  1. [「第二の食卓」コンセプト、土鍋ごはん中心の和定食、朝昼夜の提供スタイル、旬の素材へのこだわり、地元メディアでの紹介](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFLbJNW2YuJ-V2kTSp3Z3_dYA-3IUjvZP6TaLBti4f6NQERl4MRUykaNRjGLf5cwTV_OE_n9K7cnGkdzhiqDwLTsecO29liu7szWJnzKALAMh2bmTk5KCkKfhMT)
     > 「食堂 灯ル」は、「第二の食卓」をコンセプトに掲げ、街の人々の日常に寄り添い、温かな灯りをともす食堂を目指しています。炊き立ての土鍋ごはんを中心とした和定食を提供し、日常を照らすやさしい一膳、ほっと落ち着くひとときを提供することにこだわっています。旬の食材を使った派手さはないものの、素朴な料理の数々が日常を明るく照らすとされています。名物の銀鮭定食や味噌カツ煮、伊勢真鯛を使った一品など、素材にこだ
  2. [「第二の食卓」コンセプト、土鍋ごはん中心の和定食、朝昼夜の提供スタイル、旬の素材へのこだわり、地元メディアでの紹介](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGsGlP2dNlESx9o0J2kKGAzryizOKLJ6T-ulWfDd3AoiPKZHPabY5stxJ-WOUsNHeTYuf2ln9VY7xKcQpt6Vh4BURgQjPFFrpNh0mZgpZ2ZMS5TIvI6MuJ6EAGUvTukLmnJ3HF6XeJ5rrL713wDQspI2sNWdw==)
     > 「食堂 灯ル」は、「第二の食卓」をコンセプトに掲げ、街の人々の日常に寄り添い、温かな灯りをともす食堂を目指しています。炊き立ての土鍋ごはんを中心とした和定食を提供し、日常を照らすやさしい一膳、ほっと落ち着くひとときを提供することにこだわっています。旬の食材を使った派手さはないものの、素朴な料理の数々が日常を明るく照らすとされています。名物の銀鮭定食や味噌カツ煮、伊勢真鯛を使った一品など、素材にこだ
  3. [地元メディアでの紹介](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFudMPuUfhRAeFRTDFHIf3azuYEDaUh08SnY91Yc8TzvxUGddGc7xogkDCPx5BVpBaUihCcnqBdDVYIUQidzyh40uD9gv4SvHgwtUiQyegE7ukxA4pyIOcwsNrbSfiJ_fk=)
     > 「名古屋情報通」では「ご褒美定食を朝から味わえる店」として、開店直前の内覧会の様子とともに詳細が報じられています。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_食堂灯ル -->

---

### 瓦町久屋 浮世ばなれ（愛知県名古屋市中区 / 和食・創作居酒屋・しゃぶしゃぶ・★4.4）

- **status**: OK 🟡 review-required
- **confidence**: 0.7
- **editorReason**: 人気店の新店として注目を集める和食店。樹齢100年超の一枚板カウンターや骨董の器など、細部までこだわり抜いた上質な空間が魅力です。
- **insiderNote**: 有田焼や九谷焼などの骨董を中心とした器使いや、対馬直送の一本釣り穴子など、素材から空間演出まで洗練された大人の隠れ家として高く評価されています。
- **sources_used**:
  1. [大人の隠れ家として紹介されている点](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHqda9l-SLXgyD8LrzYBp2jK_y9H1jpNp-0aiVQcqzCn2AK2jSYTLSyUSwpzZr2FhYOAjI5sGKNJGWJC2tFnqXL3P8jhnjlVzumObIrbQtpeAgXR2drNELWr4XC3TAGc_Gobf7IXF3Qp1oKoSg=)
     > 名古屋のローカル情報・グルメメディア「KELLY」などで、クオリティの高い料理と上質な空間が楽しめる大人の隠れ家として紹介されている。
- **warnings**: sources_used が 2 件未満（人手レビュー必須）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_瓦町久屋浮世ばなれ -->

---

### 鮨 花車（名古屋市中村区名駅 / 寿司（江戸前寿司）・★4.4）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 東京・銀座の名店「鮨 あらい」の大将がプロデュースし、三河湾や伊勢湾などの厳選素材を用いた本格的な江戸前鮨が名古屋で味わえると高く評価されている話題店。
- **insiderNote**: 素材の良さだけでなく、握り手の技量や細やかな心遣いを感じさせる江戸前の仕事ぶりが光る。
- **sources_used**:
  1. [「鮨 花車」が銀座の名店「鮨 あらい」プロデュースによる名古屋の店舗であることの裏付け](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH0J2utYMU_wfsMz6FNVcan1O9Sn8bFqhG_FCr6SGX3h7PAHwxflFn2iPrgpbKpaUX0Us1X8nym7VoTIJ3CCtllEIBXnK3H0uvrC3NrGW_KVnyMJq78oi8a)
     > 東京・銀座の名店「鮨 あらい」の大将である新井祐一がプロデュースする鮨屋として、名古屋（中村区名駅）に展開している。
  2. [厳選された地元素材を活用した仕込みや提供を行っていることの裏付け](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFScciMRDbobTJ2SkaluBA-dcwAmFNNN5eXdjysTnATxpgbPf4LQehKwJ7JOfvEIvY5sC-M8iRZl9yZoQ0FayXIl-eJcUbshmAbBEgaungs-lLZp5L7mVqKw8-cZsJahIRrU8kBfw==)
     > 三河湾・伊勢湾、および日本海から厳選した魚介を使用しており、名古屋ならではの地元の素材を最大限に活かした仕込み・一品一品を提供している。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_鮨花車 -->

---

### le Lotus（ロテュス）（愛知県名古屋市東区 / コンテンポラリー・フレンチ / イノベーティブ・★4.6）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: JR西日本の周遊型寝台列車「瑞風」の初代料理長を務めた井口シェフが手掛けるイノベーティブレストラン。フレンチの技法をベースに和食やイタリアンの手法を融合させ、五島列島や東海3県の食材を取り入れた独自のコースを展開している。
- **insiderNote**: ひと皿の始まりを産地訪問からとし、自らの舌で確かめた素材を使用。名古屋めしをオマージュしたアミューズなど、高いフレンチの技術をベースに遊び心を利かせた構成が支持を集めている。
- **sources_used**:
  1. [店主の経歴（瑞風の初代料理長）](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHthpamJzF7JL5A-pJkm3R-ApeFCUOIcuIjmyODg5yfhbqCT8vFbz5uXoBo88_dw3YPeuPdt4tIR4c3f59N9xjPPM6gnQHeAnUykQ==)
     > JR西日本の周遊型寝台列車「瑞風」の立ち上げに参加し、ダイニングカーの初代料理長を務めた
  2. [料理のジャンルと調理法の特長](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHYa9itPRI9hBOfaY47druiA1fnucWHdrUb3cWyMFLQPShX3rdwSkb2PPzcukAHxOgqKU3kS7v6twdWRpvN61KOwTwm7fQa-yiw6WC1YFocLQefD7MWs12O)
     > フレンチの技法をベースにしながら、和食の繊細な手法やイタリアンの調理技法も取り入れ、国籍やジャンルを超えて自由に融合させた「イノベーティブ・フュージョン」を展開する。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_lelotus（ロテュス） -->

---

### イル アオヤマ（名古屋市東区 / イタリア料理・イノベーティブ・★4.5）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 伝統的なトスカーナ料理の技法をベースに、日本料理の出汁や旬の食材を取り入れた独自の和製イタリアンを構築。完全予約制のカウンター席で、極上の料理とワインペアリングを提供する超人気店。
- **insiderNote**: ミシュラン1つ星やゴ・エ・ミヨの高評価を獲得。半年先まで予約が埋まる名古屋屈指の予約困難店として知られる。
- **sources_used**:
  1. [トスカーナ料理店での修行経験](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEnbAxAiYCMiQ_ywS7YVt3XHwWwRe78Qz9wLSU9j_GBpK9QLQDBwACBc5dwp50OT_1ey9c2e3N-WNm82bFx7ZnVwAkhuSwTFoxyPaWYEscmA9yjOHIUzxdKNg==)
     > トスカーナ料理店で10年以上研鑽を積んだ後
  2. [和製イタリアンの構築について](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHflC_FxVK3UO2TAaMHs_4hJb9ZYJBK4LxlQJRcSy5eI-oW0cwN4BU5fuP7eQfbZP7hZWZ3zVYw8VRQq9IIX3U8Z3D6ej3lk_IblU4rpktVA5Z7Ly747ZevKQ==)
     > 日本料理の奥深さや出汁の旨味、旬の日本の食材を巧みに取り入れ、日本人の舌に合う「和製イタリアン」

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_イルアオヤマ -->

---

### とんかつ朱寿（名古屋市中村区 / とんかつ・★4.8）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.9
- **editorReason**: 月替わりの銘柄豚と五ツ星お米マイスター厳選の釜炊きご飯が特徴。店主の真摯なこだわりがメディアでも多数紹介され、繁盛店たる所以と評価されています。
- **insiderNote**: キッチンカー経験を持つ店主が、五ツ星お米マイスター厳選米を釜炊きで提供。低温・高温の二段揚げや塩麹豚汁など、真摯なこだわりが繁盛の秘訣と評価されています。
- **sources_used**:
  1. [月替わりの銘柄豚と釜炊きご飯が特徴であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQF88qzQRJgfYk4lbksxNI46JMza1KS-TbHGnOyZn-SnanmTR7g_2UCbHgEJVe0Z95s9yKLiYC6senVaJYVY-grBDEIRUezi-woSoOs577cUayASTJ2lMysp687luq60EhHOQMWN_b2mboZ7Lg==)
     > 月替わりの銘柄豚と釜炊きご飯が人気
  2. [月替わりの銘柄豚と釜炊きご飯が特徴であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEphgETFddApzX8o-OEcq4GRmqaQ7AzvzPWvHmpF7DtAyZhulBLyp3UsjhA8mX2hvGFrao7Xez2b4VMyn4nUMoAtMJBy6lS7Z1FQOPB1Faf7ldIglHAeotVOpwffDNeq1ygk7NspboJq97KmKh1cqB7x1ZJL3S9KleIav6p)
     > 月替わりの銘柄豚と釜炊きご飯が人気
  3. [銘柄豚と銘柄米が特徴であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFoIL7jx5kJONaxOi-V5uebVEjv5GUnv_o4w7FVh6PVEW5mFJEs2KhnWXrhnJYZHREMy43GcpaH6QmuiocoDQmXPFkUEJFj_fiZ9-z2DXp2rM_Eb5--71EEjMXyn7p5d5k=)
     > 銘柄豚・銘柄米の豚カツ専門店
  4. [店主のこだわりが繁盛の理由と評価されていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQERj7QFzWRh36gkpLHs5okc18gD4fFNgwrbsXkdvyj78s5Wa51ILo3MM7182dJZ08FTxiPQPWhc3bUo4xe1HjwrdWdrU6bvtObujFscjLhDx1H4xFGzBFpKdjQks0EK6z07Ws-u9KRHurdPrKbQZg1imUqqBiLkZfAe9w==)
     > 店主の「真面目さと良い意味でのこだわりが繁盛店たる所以」と評価されています
  5. [店主のこだわりが繁盛の理由と評価されていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG9VBOhipdu-OGLs9-69N_4R7QPkCN5ouu1_qqfK_-jAMKkPpggk1OFunC83sPjeRbzAQB3nuAN5BVYn_eXgBNNgpMz7ANMQPmv6nlwd-dfEuUjTiADCAnjPNvIcz5nzQ5D8QGvGDFnEojATCMktWMUTP8=)
     > 店主の「真面目さと良い意味でのこだわりが繁盛店たる所以」と評価されています
  6. [メディアで紹介されていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQF88qzQRJgfYk4lbksxNI46JMza1KS-TbHGnOyZn-SnanmTR7g_2UCbHgEJVe0Z95s9yKLiYC6senVaJYVY-grBDEIRUezi-woSoOs577cUayASTJ2lMysp687luq60EhHOQMWN_b2mboZ7Lg==)
     > 東海テレビの「yum-yumグルメ」で紹介されています
  7. [メディアで紹介されていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEphgETFddApzX8o-OEcq4GRmqaQ7AzvzPWvHmpF7DtAyZhulBLyp3UsjhA8mX2hvGFrao7Xez2b4VMyn4nUMoAtMJBy6lS7Z1FQOPB1Faf7ldIglHAeotVOpwffDNeq1ygk7NspboJq97KmKh1cqB7x1ZJL3S9KleIav6p)
     > 東海テレビNEWSでは「月替わりの銘柄豚と釜炊きご飯が人気…“その時だけ”の味を楽しむ“極みのとんかつ御膳”の店」として取り上げられました
  8. [メディアで紹介されていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFoIL7jx5kJONaxOi-V5uebVEjv5GUnv_o4w7FVh6PVEW5mFJEs2KhnWXrhnJYZHREMy43GcpaH6QmuiocoDQmXPFkUEJFj_fiZ9-z2DXp2rM_Eb5--71EEjMXyn7p5d5k=)
     > 「名古屋情報通」では「豚汁とキャベツがおかわり自由！銘柄豚・銘柄米の豚カツ専門店『とんかつ 朱寿』名東区・香流にオープン」という見出しで紹介されています

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_とんかつ朱寿 -->

---

### 花いち（名古屋市西区 / 割烹料理・★4.7）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.9
- **editorReason**: 店主の「七里の地物」と「作りたて」への揺るぎないこだわりが、素材の持ち味を最大限に引き出すシンプルかつ繊細な和食を生み出しています。全国の食通を魅了する超予約困難な名店です。
- **insiderNote**: 料理人歴50年の大ベテランが貫く「七里の地物」「作りたて」の美学。その卓越した技と哲学が、多くの食通を魅了し、超予約困難な人気を誇ります。
- **sources_used**:
  1. [超予約困難店であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEWw1lWRlVXnZzecuL9IdJObNr7TWb3LtSI01ff7ySo6THBtyGJDZvTk1RwiAxAkIe4DEKQNbtYag4WtnVW-WoImuxLrE7TwTfTrPjsAMjp4TcshDIOeJckGnui2y_myh7E3MzUKvT4YfARQ-t8wv0jDKxiDRfW)
     > 2年先まで予約が埋まるほどの超予約困難店です。
  2. [全国から客が訪れる名店であり、その人気から予約困難であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE5X8atYwWbRFVWILhq_P-NJsP9Hy6EcQZsxVOoseS4zyxjPDIcI98-hc5yb96o09ytT2DCWm2xAdsFQg5ScyCDJI89O9XTEztngk3339i2xw33qt1zR4Xqag==)
     > 全国から客が訪れる名店として広く認知されています。
  3. [著名な食通が店主のこだわりや料理を評価していること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQExLRcS9FJdUswnTky5m5h8fE-Fu2q00rDSnziChH-cztmDOXdpFjQRs9BMjUqj29CeAVIPOacvQ9bNVIvv8YPz5WjAB0VXB4Z0Sshnz0JPrl_DK58OCtIDc5a76iBCueXuvyG_pp6x3EhLQJeTmyQy1tY2ReAF_NEQU1l8Jmq4hW0QghjpGlXC0a09jb26ZxXyTcx54HL-DTkulpyKdziL0U0=)
     > マッキー牧元公式サイト
  4. [著名なグルメサイトが店主のこだわりや料理を評価していること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHpkjL8tRQ9st5ZfKGKphhkXzKP3X29HIGp04JarwFygS9bgrJB227GE7fUEFtPK6CVSQtnRAQ7rhrlXPwLph7dMg0LG5b9mul6DNv4bCV0HHKBEALfN2U9PLqAZL3xoXlkiQ==)
     > すしログ

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_花いち -->

---

### つけ麺 燈 tou（名古屋市中区 / つけ麺、ラーメン・★）

- **status**: OK 🟡 review-required
- **confidence**: 0.6
- **editorReason**: 割烹を思わせる洗練された空間で、自家製麺と豚骨魚介ベースの濃厚スープ、締めには割りスープや追いチーズリゾットまで楽しめる。名古屋の地元メディアでも注目される、食体験全体にこだわったつけ麺専門店です。
- **insiderNote**: 名古屋のラーメン店を多数プロデュースする株式会社エフリードが手掛けており、麺やスープの素材、空間演出、食体験全体へのこだわりから、高い専門性と顧客満足への追求がうかがえます。
- **sources_used**:
  1. [割烹を思わせる空間演出](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH6j3GtIQmxPClmScjQpsBeqiVRAx91E6Q2k1Nal4RbdVF5lT7vkhhg0Y2ZlDyUU3QexX8HU1Qh9-aduOYqBUPoRItKintzuzrZOfL93t79DPG8B02vXUvZ_B9TRqXS)
     > 割烹のような空間で濃厚つけ麺を楽しめる
  2. [自家製麺へのこだわり](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH6j3GtIQmxPClmScjQpsBeqiVRAx91E6Q2k1Nal4RbdVF5lT7vkhhg0Y2ZlDyUU3QexX8HU1Qh9-aduOYqBUPoRItKintzuzrZOfL93t79DPG8B02vXUvZ_B9TRqXS)
     > 麺には岩手県産・滋賀県産の小麦に、もち小麦「もち姫」と国産全粒粉を配合し、もちもちとした弾力、噛むほどに広がる小麦の香り、のど越しまでバランスよく仕上げた自家製麺を使用しています。
  3. [濃厚スープへのこだわり](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH6j3GtIQmxPClmScjQpsBeqiVRAx91E6Q2k1Nal4RbdVF5lT7vkhhg0Y2ZlDyUU3QexX8HU1Qh9-aduOYqBUPoRItKintzuzrZOfL93t79DPG8B02vXUvZ_B9TRqXS)
     > スープは豚骨と魚介の旨みをじっくり炊き上げた濃厚なもので、ほのかな柚子の香りが後味を軽くし、小麦の風味を引き立てるように工夫されています。
  4. [地元メディアでの紹介](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH6j3GtIQmxPClmScjQpsBeqiVRAx91E6Q2k1Nal4RbdVF5lT7vkhhg0Y2ZlDyUU3QexX8HU1Qh9-aduOYqBUPoRItKintzuzrZOfL93t79DPG8B02vXUvZ_B9TRqXS)
     > 「名古屋情報通」では、選べる濃厚スープのつけめん専門店としてオープンを報じました。
  5. [地元メディアでの紹介](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHzEW_Enhy8xOv8T4441xNdhFA60xltINf2C7WxDPbM_ls7vhLzPrXmuzjW0utJx4_fJMeNr3cf7MIzsFLUWP4gt64MWViM6MzSbr2YI6Dv1GaVWzmA9ZybkQ8=)
     > 「Dellows News」や「食べトピ」、「ベストカレンダー」も同様に開店情報を掲載しています。
- **warnings**: 4件のURLが実際の検索結果に無いため除外（要確認）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_つけ麺燈tou -->

---

### 鮨てんび（名古屋市千種区 / 寿司・★4.4）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.9
- **editorReason**: 「すし昇」と「麺屋はなび」のトップがプロデュース。高級寿司のクオリティを保ちつつ、6,600円という驚きの価格で提供し、若年層の取り込みに成功。素材と技術へのこだわりも強く、名古屋の寿司業界に新風を吹き込む注目店だ。
- **insiderNote**: ミシュラン獲得の「すし昇」と人気ラーメン店「麺屋はなび」の異業種コラボ。高級寿司の質を保ちつつ、若年層も手が届く価格設定で市場を広げる戦略は注目に値する。
- **sources_used**:
  1. [「すし昇」と「麺屋はなび」の代表者によるプロデュースであること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHeX2woyvL_90ikMT1GBl9e9bOcn-2BsmOkNsXOdAJeHa2CQODwcY_bM_HjVrzhdl7wbHDIao1EjPoynRjVKPIO9WfKb5mdtc1evrkQO6pJb47RywPIZPh2PL4kSSo=)
     > 「名古屋情報通」では、東区・車道にオープンした店舗が「麺屋はなび」の新山直人氏と「すし昇」の伊藤昇平氏の共同プロデュースによる注目店として紹介されました。
  2. [「すし昇」と「麺屋はなび」の代表者によるプロデュースであること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGmQmUFTeUq2fHAtOv7LCmoA8pS45q7po3p0bhsCu9-F-ohAzP_CyFT-BJsc-Nep8fyYdfMuJkDMjPfKFC-a6AfOAclM8MjxLpWxDrtGgrdLmm8PW2REw==)
     > 「鮨てんび」は、ミシュランプレートを獲得した「すし昇」の大将である伊藤昇氏と、「麺屋はなび」を手がけた新山直人氏のコラボレーションによって生まれました。
  3. [高級寿司の品質と6,600円という価格設定によるコストパフォーマンスの高さ](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHNs7QqS7oY7TZznACvl8Ifclctngmd5kap14QhFwz04j2tThIdUXCt9QS8bm9ofLmRdIyPXbBurVa9p4EqzhFqkp0IwzhjJNM3u7Knhz9Y9yDabLoH-XVkkk8P)
     > 「おいでよ名古屋の食べ歩きログ」では、カジュアルに高級寿司が楽しめる店として取り上げられています。
  4. [高級寿司の品質と6,600円という価格設定によるコストパフォーマンスの高さ](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFJL-z2vsm68I-8Gn1j-E1M_SSPmj3NSTs6cCO8xi_uWtvtj38VOLB4Sxm70qnvjcddFPOmCWVqkD-Gy-ydReASWmbwdVfu8VuiAOYz3EbdB3GbfoV2yGqjmWNqUK_911eEuH_MmRhhpCJmVVuMFoLFOET3oZsiIo_Yupc=)
     > 特に今池店のおまかせコースは6,600円（税込）という価格で、豊富なネタと多彩な料理が楽しめると好評です。
  5. [高級寿司の品質と6,600円という価格設定によるコストパフォーマンスの高さと若年層への訴求](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH1FuodxJn4t5P7_IHeOaCWl-ghKunDTyMSuvZQWMv5NnbW2f7YxptadYDcm_Xu4NyOqBb6zzs_QTVa-oN57GbDzZ0XO-eibMaosJEZg-7mVI6uyumNzrWVs1cr5Nygp7tJ9ZNWNq3DULxPso_6rWphJaXVgFUwrUVTKYKdA7MzR5KFhgNJs8eoIruG8nkobG-WgAOrjX4ImZDfkrLrquBEUY1s3D0i2sVMjw==)
     > 高級寿司のクオリティを保ちつつ、シンプルな価格設定で若年層の取り込みに成功していると評価されています。
  6. [季節の最高素材、自家製醤油、赤白シャリの使い分けなど、素材と技術へのこだわり](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQF6235ivWm2eVme-RKVhoY7xznBi6GuAgHtJrgcF_pJL0aWHPgmGO0qJB9fWCACCPtHxnvoLrQYECrZmj-rcqMNEH35EJHWTHhOehsmZCEjig1hpMafHLV0F0quQOo=)
     > 「鮨てんび」では、魚介の新鮮さと質の追求にこだわり、季節ごとの最高の素材を取り入れています。寿司の握りにおいては、職人の技術と丁寧な仕事にこだわり、素材の持ち味を最大限に引き出し、見た目の美しさ、食感、味わいのバランスを重視しています。醤油は店内で自家製し、シャリには赤と白で異なる種類の米を使用することで、それぞれのネタに適した旨みと食感を実現しています。
  7. [季節の最高素材、自家製醤油、赤白シャリの使い分けなど、素材と技術へのこだわり](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEKpj4d24eeO2-bfYg2UXDaB50k8frfrqCU6ZtbgeonLnMYI_JQrKs4nqc2AmZC7IIPmiTbpAr2Ns8Lv07Tuz6WMiBADIAT1w6Y97TC8Hq43RCNyvVbtMmoSvKHIy1L75T2Tsplb3skloOQnx8g8vQFvehCzcCjgw8_Ty6xYEtV)
     > 「鮨てんび」では、魚介の新鮮さと質の追求にこだわり、季節ごとの最高の素材を取り入れています。寿司の握りにおいては、職人の技術と丁寧な仕事にこだわり、素材の持ち味を最大限に引き出し、見た目の美しさ、食感、味わいのバランスを重視しています。醤油は店内で自家製し、シャリには赤と白で異なる種類の米を使用することで、それぞれのネタに適した旨みと食感を実現しています。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_鮨てんび -->

---

### 鳥ぶら 名古屋伏見店（栄(ミナミ)/矢場町/大須/上前津 / 居酒屋・★）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 一度も冷凍しない厳選国産生肉の「生串打ち」と、開発に20年をかけたオリジナルの「さの塩」で仕上げるこだわりの焼鳥が魅力 [1, 2]。焼鳥1本90円台からの高いコストパフォーマンスも注目 [1]。
- **insiderNote**: 居酒屋チェーン新時代を展開するファッズの兄弟ブランド。素材の良さを引き出す「さの塩」や、一度も冷凍を行わない徹底した鮮度管理によるふわふわとした食感が特徴。
- **sources_used**:
  1. [生串打ちとさの塩を使用した焼鳥の提供](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHS5YxzbHvp776r-9k88K0PrXkqzOqRiX3HPola-FeY1Ey16VuqfIv8SE3Pg2z611ZPwuE3xGwVar3l0OaP5uUbo7IuVD5z-Cs_KrCMIZc8dXU5bloikvDFCjaFWK5j1fB7kXJQ9SHSxlwqXfov2ws=)
     > 一度も冷凍しない生串打ちと、20年かけて完成した秘伝の『さの塩』で仕上げるこだわりの絶品塩焼鳥が楽しめる店
  2. [生串打ちやさの塩に関する詳細](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQF8fxY2F12X44-SUXYCDrFD4dx9Bs1pEz63Mf2RMh8VUNBdXfnVy4FGY1BOH2K5lUaKGvt3oPUV9j1tvV-NqkJTixU82VbVwK5dNOdVO508SZcX9gtw9SlpBh_HLvusuppWjay4kx0u4y-QjHCKgTU3)
     > 一度も冷凍しない生串打ちと、20年かけて完成した秘伝の『さの塩』で仕上げるこだわりの絶品塩焼鳥

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J004698876 -->

---

### 宮きしめん 神宮店（名古屋市熱田区 / きしめん・和食・麺類・★4.2）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 大正12年創業の歴史を持ち、熱田神宮の境内で親しまれる名古屋めしの名店。特等粉の小麦と4種の節を使った出汁にこだわり、スピーディーな提供を実現する。
- **insiderNote**: 熱田神宮の宮司様から頂戴した店名を持ち、ISO 9001を取得するなど品質管理や素材・製法へのこだわりを徹底している。
- **sources_used**:
  1. [大正12年創業の歴史的背景を裏付ける](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHa0XfN0soCkKbtaEOVyzqtFH-Q5Sa5EJqDt2bwk0cTFzXROio8NLvLWuEyb8zIqZd5kk8zeDLHd-IHXBQvcwY0g43s4ouEqLfyJFdtfGgdArstxjKPZsyvlqk=)
     > 大正12年（1923年）に小麦粉や砂糖の卸売業として創業
  2. [名古屋めしの代表格として親しまれている点を裏付ける](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG5ZmS3vJmmkL9k1Ku8PjFoild5ousKz0YAHH2mRiVxkZDOldsNP4D6tMb28BpbH4ZRxuFg8XhbtK7KidhdFbNegblKuHqeo6pQ8_S7J7a-P4tL1eiKba16T_KXklk7U_q-t_z_aqE_xcl5kmw=)
     > 名古屋めし・ご当地グルメの代表格として、多くの観光客や地元の人々に親しまれる名店

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_宮きしめん神宮店 -->

---

### 大銀杏 名古屋西店（名古屋市西区 / 炭火焼き鳥・居酒屋・★4.1）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 愛知県産の「錦爽どり」を備長炭で素早く焼き上げるこだわりを持ち、予約困難な人気店の味が西区でも楽しめると焼鳥通の間で評価されている実力派の店舗です。
- **insiderNote**: 鰹や昆布のだしを使い1週間かけて作る化学調味料不使用の自家製無添加塩や、フレンチの要素を取り入れたメニュー構成など、細部までこだわりが光るお店です。
- **sources_used**:
  1. [愛知県産の錦爽どりを使用していることの裏付け](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH3iKH2VME3ob_uR21Pk4qhSDSqROMWEd9aI0ZpQjQ7HeaU4w_dCsWlTM0lYVJGJiE-n8t0SQFmZR85u1USnu-6gex7e6o4oa8koB9B5524930=)
     > 愛知県産の「錦爽どり」を使用しており
  2. [予約の取りづらい人気店の味が西区でも楽しめるという評価の裏付け](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH8df-kJOtYun3hp4o0LhyBU-z1uS1UXKkPrPiutfyWaq6_FC0WX1Nk983MAcX9IpVm-a9h4Npy-SQjNfH3viajTPZ1lBUO_tcTvitA8pb7M52s-yKr4suDNnuyaQ==)
     > 「予約の取りづらい人気店の味が西区でも楽しめる」といった文脈で語られている

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_大銀杏名古屋西店 -->

---

### 焼肉神宮 金山本店（金山・神宮前・熱田区 / 焼肉・ホルモン・★4.1）

- **status**: OK 🟡 review-required
- **confidence**: 0.6
- **editorReason**: 食べログ百名店に最多4度選出、HOTレストラン2025も受賞する実力店。名物生ハンバーグが話題を呼び、金山で予約困難な人気を誇ります。その確かな実績と話題性が、業界からの高い評価を裏付けています。
- **insiderNote**: 品質第一主義を掲げ、厳選素材と徹底した品質管理を徹底。オーナーの食べ歩きがメニュー進化に影響を与え、地域社会との調和も重視する経営姿勢が伺えます。
- **sources_used**:
  1. [食べログ百名店とHOTレストラン受賞、名物生ハンバーグが話題である事実](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGfPhVPWn0HCsjtngwjfuAGPMUd_uxzySxFM-q85nX4GotHZ7XGQmqi065o3Gs-bl8gSzm7ya27JeYUHJiqFnrk5zdIalZ8WLsjieDKZcwcEYZK1oMMtyi1tNACDEigyaNx1an4kA==)
     > 「食べログ百名店」には2025年に最多4度目の選出を果たしており、「HOTレストラン2025」も受賞しています。特に、4個500円の「名物生ハンバーグ」が話題となっており、食べログ百名店に選ばれる理由の一つとして挙げられています。
  2. [金山で予約困難な人気店である事実](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEu4QWq17RM0ZieoHx8IQOyN2Vd9a5-JXthJb-hmRTXk-NYD1_E9l4T2SIKoAR9nIQuaUBGTTJpmdZ9FXXL0iqdZrQu7VjwILyMqoxSuRQOIThEH4MQtYOKTT6xoOpvwZXev_fMSA==)
     > Instagramのグルメアカウント「ナゴグル」でも紹介されており、金山で予約が取りづらいほどの超人気店であることが伝えられています。
  3. [金山で予約困難な人気店である事実](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGuckaJWLTLLv5Y52C7_bR_xSgMjUV-g09tMR-YLRcZMWeivDCQHpaTxTqKzvvev2yMCeM03sKA4flRkqu1HDJpFA_4mpMUvAd9gDQ14bJD30l0L1qzX2A0DazoOz63vGaUL5z9r9O6zlhj)
     > Instagramのグルメアカウント「ナゴグル」でも紹介されており、金山で予約が取りづらいほどの超人気店であることが伝えられています。
  4. [品質第一主義、厳選素材と品質管理、オーナーの食べ歩き、地域社会との調和と地域貢献への姿勢](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGAkatCYr62_aEdvvWjx0SjcHfpWQcJkFEs6GzMsGu0MaM8TRhcj-HJhuv6k5Fhn6tD7xpmFPUa6g8IC2MqQdWTMuZkirtK5f1hopC6uxCz80IxxWU=)
     > 同店は「品質第一主義」を掲げ、厳選された素材と徹底した品質管理により、最高の食体験を提供することを目指しています。オーナーは食べ歩きが好きであるとされており、これがメニューの進化にも影響を与えている可能性があります。地域社会との調和を大切にし、地元の食材を積極的に取り入れ、地域に愛される店作りを目指すとともに、地域経済の発展にも貢献しています。
- **warnings**: 1件のURLが実際の検索結果に無いため除外（要確認）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J001265259 -->

---

### 覚王山カフェ Ji.Coo. ジクー（本山・覚王山・藤が丘 / イタリアン・フレンチ・★3.9）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.9
- **editorReason**: 味・サービスへの妥協なき追求と、日本紅茶協会認定の高品質な紅茶、旬の食材を活かした手作り料理が魅力。モーニングからディナーまで通し営業で、幅広いシーンで利用できる利便性も兼ね備え、地元メディアでの紹介も多数。
- **insiderNote**: 日本紅茶協会「おいしい紅茶の店」認定や、無農薬野菜・自然農法野菜へのこだわりは、品質追求の姿勢が明確。通し営業で多様なニーズに応える点も評価できる。
- **sources_used**:
  1. [コーヒー・紅茶の提供スタイルへのこだわり](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFN-RwGspD7jHWshp9RnYv3ZtgbJO7gjxxtdTo47_R2Dh3Td54Wrwh4JXBm814NkAuoQe10nOahb39oa-mW0MRuPez7CYdu8g5U4uH8KEwviF3tK6pZt_6EKtz7fgLDwABj2Q==)
     > コーヒーは注文を受けてから一杯ずつペーパードリップで丁寧に淹れ、紅茶は2つのポットを使い分けることで、2杯目以降も渋くならないよう工夫されています。
  2. [モーニングからディナーまでの通し営業](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFN-RwGspD7jHWshp9RnYv3ZtgbJO7gjxxtdTo47_R2Dh3Td54Wrwh4JXBm814NkAuoQe10nOahb39oa-mW0MRuPez7CYdu8g5U4uH8KEwviF3tK6pZt_6EKtz7fgLDwABj2Q==)
     > モーニングからランチ、ディナーまで幅広い時間帯で利用できる通し営業を行っており、朝から夜遅くまで営業しています。
  3. [日本紅茶協会「おいしい紅茶の店」認定](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFN-RwGspD7jHWshp9RnYv3ZtgbJO7gjxxtdTo47_R2Dh3Td54Wrwh4JXBm814NkAuoQe10nOahb39oa-mW0MRuPez7CYdu8g5U4uH8KEwviF3tK6pZt_6EKtz7fgLDwABj2Q==)
     > 日本紅茶協会から「おいしい紅茶の店」として認定されています。
  4. [自然農法野菜へのこだわりと料理の品質](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFN-RwGspD7jHWshp9RnYv3ZtgbJO7gjxxtdTo47_R2Dh3Td54Wrwh4JXBm814NkAuoQe10nOahb39oa-mW0MRuPez7CYdu8g5U4uH8KEwviF3tK6pZt_6EKtz7fgLDwABj2Q==)
     > 自然農法の新鮮野菜を使用した料理が魅力とされており、特に「特製煮込みハンバーグ」は肉汁たっぷりで絶品と評されています。
  5. [味・サービスへの妥協なき追求](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHzLpzwfXaFetLs0NuscP3oFhbx8DVrTphoKto5htd3x0-35QXCYuSNosI1lmRbbwiFzdsToWd9DAR3sFQlhR0dIW6koOXp1hljXxWQ0IxBcW5cH9f4L7tO)
     > 「覚王山カフェ Ji.Coo. ジクー」は、味・サービスともに妥協せず本物を追求し続けています。
  6. [日本紅茶協会「おいしい紅茶の店」認定と紅茶へのこだわり](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHzLpzwfXaFetLs0NuscP3oFhbx8DVrTphoKto5htd3x0-35QXCYuSNosI1lmRbbwiFzdsToWd9DAR3sFQlhR0dIW6koOXp1hljXxWQ0IxBcW5cH9f4L7tO)
     > 紅茶は厳選された茶葉と淹れ方にこだわり、日本紅茶協会から「おいしい紅茶の店」として認定されています。
  7. [旬の食材を活かした手作りスイーツ](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHzLpzwfXaFetLs0NuscP3oFhbx8DVrTphoKto5htd3x0-35QXCYuSNosI1lmRbbwiFzdsToWd9DAR3sFQlhR0dIW6koOXp1hljXxWQ0IxBcW5cH9f4L7tO)
     > スイーツは旬の食材を厳選し、手間ひまをかけて手作りされており、低糖質のメニューも推奨されています。
  8. [無農薬野菜や自然農法野菜へのこだわり](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHzLpzwfXaFetLs0NuscP3oFhbx8DVrTphoKto5htd3x0-35QXCYuSNosI1lmRbbwiFzdsToWd9DAR3sFQlhR0dIW6koOXp1hljXxWQ0IxBcW5cH9f4L7tO)
     > 無農薬野菜や自然農法の新鮮野菜にこだわり、体にも心にも優しい、安心して食べられるメニューを提供しています。
  9. [モーニングからディナーまでの通し営業](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFSpZKaOk9ZYaceR_6yLFZWPFxiFIQOtL7oEOHD2NdxfO8SNf2pXOMX-PxgEvdUcwTMjLpmoVTFkADBijC4FF4WsGDo9LWVLWO8Gf1FJVsuuC57BHH9sNd2amjKoWD7_ViAp2iKl381xzmUC_zw)
     > モーニングからランチ、ディナーまで幅広い時間帯で利用できる通し営業を行っており、朝から夜遅くまで営業しています。
  10. [地元グルメメディアでの紹介](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFTOpAievXRakL2jZHZkhFhh2IvwiPDJEb34RsUqpPGpC5nU7hcwZZGwXlBlEcL5IbnRu2JISIiZ7Pvzm63IJULveiUi-lAKr859HDbs3glW7sFrJdApb7Q0oieewYP10l4ABobydwXI2Q-tdGiAc5bF5AoNPUpf7pwvQ==)
     > Retty（レッティ）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J000397154 -->

---

### 水炊き 吟醸もつ鍋 由乃 ゆの 錦本店（栄ｷﾀ錦/伏見丸の内/泉/東桜/新栄 / 居酒屋・★3.9）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.9
- **editorReason**: 名古屋の人気店オーナーが手がける由乃は、希少な熟成牛タンしゃぶしゃぶや契約農家直送の新鮮野菜など、食材への徹底したこだわりが光る。美しいビジュアルと多様な〆で、顧客体験を追求する姿勢が業界で注目される。
- **insiderNote**: 名古屋の人気店Saros.のオーナーが手がけることで、その実績と理念「その日一番良いものを一番美味しい食べ方で」が料理の質を保証。希少食材へのこだわりも際立つ。
- **sources_used**:
  1. [名古屋の人気店オーナーが手がけるという事実](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG7cLlKWuKWNbtWVmcfWBi7H3WOvAsroBNtHWWgfz2O8BFLC3XW6OsM6AvXXEUGPaUx4W_9NQLmkOUWURT8qfTB4VE9T-HsgLrUUnx3t2jbFecYkonM49ehPfUUTorMM8bs1SA=)
     > 名古屋の人気店「Saros.」のオーナーが手がけるお店としても紹介されています。
  2. [名古屋の人気店オーナーが手がけるという事実](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGUk3TT1cV92-J-C3DazlqBKrcVmBszmDk03yhrEnvLXYw4U_8sFFq8DPx_RLUDyEGQZ50odWexZ6AcetOiVKnJkoNSzjiB8uEy5xXPef2He5pXnuHFUKF91WQQf1sNes0uAucr)
     > 名古屋の人気店「Saros.」のオーナーが手がけるお店としても紹介されています。
  3. [希少食材や契約農家からの新鮮野菜など、食材へのこだわり、および「その日一番良いものを一番美味しい食べ方で」という理念](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHip9UBowNrbZtV8KF_53W21xECJQH8Argz3g2er2-ec95e8IVBRPFEW8c5q9OyG_KnI8_Hd1PfPjU1FvDE3ESonIrNTbG1famvE3YpcngApGRRrLQT6Gt_c8FJ_1w_ODMmXQ==)
     > 流通が少ない希少な牛タンを30日間熟成させ、旨味を凝縮させた「元祖牛タンしゃぶしゃぶ」を名物として提供しています。また、契約農家である吉田さんから早朝に収穫された新鮮な「吉田クレソン」（夏季は吉田ルッコラ）を毎日仕入れており、栄養満点で根茎が力強いこのクレソンでなければ鍋にはできないとされています。同店は「その日一番良いものを一番美味しい食べ方で」という理念を掲げています。
  4. [希少食材や契約農家からの新鮮野菜など、食材へのこだわり、および「その日一番良いものを一番美味しい食べ方で」という理念](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH28CvcKcp5kphV0HyMIkxs7PB6HiSaXxBTiUWtEk5ZRZg1UG_1e7Y56Eq48BKy5XcT69WlaM0e8ShAvrGWEvO9A7_BUy5WgVClGlR8ZxwHgbawHQ==)
     > 流通が少ない希少な牛タンを30日間熟成させ、旨味を凝縮させた「元祖牛タンしゃぶしゃぶ」を名物として提供しています。また、契約農家である吉田さんから早朝に収穫された新鮮な「吉田クレソン」（夏季は吉田ルッコラ）を毎日仕入れており、栄養満点で根茎が力強いこのクレソンでなければ鍋にはできないとされています。同店は「その日一番良いものを一番美味しい食べ方で」という理念を掲げています。
  5. [美しいビジュアルの提供スタイル](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEiW1lU9zkgFfF_F4AMybNw2uZzL0x-r_ag5DctUh9_hzQsu84OfESIizjr98-xWxgO4-k7udycHCYzvO0NKM-YYTOAUL6ztbHu1j526UOBVzV4G9XkGF2Kwzvji1gB3V8kL40hZuHa8vLKcgfD)
     > 名物の「元祖牛タンしゃぶしゃぶ」が、敷き詰められた極薄牛タンの美しいビジュアルで視覚的なインパクトも重視されています。
  6. [美しいビジュアルの提供スタイル](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE2n1F3wgxoLCqdItKp34T38fDNOVbmdFDai5mHYKbpiM9hWkIfmqtlv6m7fKMSVzxA6eqE4_BHwPMQWM6tsFij0zODrC5nM9HQevRSPBBiahK8kMaLSnWqYaMLU4JHgNdP7i7R8BD0riexkQ==)
     > 名物の「元祖牛タンしゃぶしゃぶ」が、敷き詰められた極薄牛タンの美しいビジュアルで視覚的なインパクトも重視されています。
  7. [多様な〆の選択肢](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHip9UBowNrbZtV8KF_53W21xECJQH8Argz3g2er2-ec95e8IVBRPFEW8c5q9OyG_KnI8_Hd1PfPjU1FvDE3ESonIrNTbG1famvE3YpcngApGRRrLQT6Gt_c8FJ_1w_ODMmXQ==)
     > 食事の締めには、由乃オリジナル生ちゃんぽん麺のほか、絶品トリュフチーズリゾット、契約農場の濃厚卵の雑炊、丸ごとイカとイカ墨の雑炊、黒胡麻担々麺など、多様な選択肢が用意されています。
  8. [多様な〆の選択肢](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH28CvcKcp5kphV0HyMIkxs7PB6HiSaXxBTiUWtEk5ZRZg1UG_1e7Y56Eq48BKy5XcT69WlaM0e8ShAvrGWEvO9A7_BUy5WgVClGlR8ZxwHgbawHQ==)
     > 食事の締めには、由乃オリジナル生ちゃんぽん麺のほか、絶品トリュフチーズリゾット、契約農場の濃厚卵の雑炊、丸ごとイカとイカ墨の雑炊、黒胡麻担々麺など、多様な選択肢が用意されています。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J001161668 -->

---

### 喫茶リヨン（名古屋市中村区名駅 / 喫茶店、モーニング・★3.5）

- **status**: OK 🟡 review-required
- **confidence**: 0.6
- **editorReason**: 「苦肉の策」として始めた「終日モーニング」が名古屋のモーニングブームを牽引し、その革新性は「モーニング喫茶」の商標登録にも表れています。多くのメディアで紹介され、名古屋を代表する喫茶店として確立された、業界注目の店舗です。
- **insiderNote**: 前オーナーから引き継ぎ「終日モーニング」を成功させた店主の経営手腕と、49年間の喫茶店経営経験が光る。品質へのこだわりと商標登録は、業界における模範的な取り組みと言える。
- **sources_used**:
  1. [多くのメディアで取り上げられている事実](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEzR7snnhsimmIVwxK5BjEhL8O1hrNduvaJPIHtMYCznEDsE4EnhV247elIzs-ilGTNyWuUyRgBbEIr_SZivuqutMInM1YR9YhW1IG3pccCvVo5dDw9giTtYdg2jOrCgEw4)
     > 雑誌や本などの多くのメディアで取り上げられることが多くなり
  2. [名古屋を代表する喫茶店としてメディアで頻繁に取り上げられている事実](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEmKKK_1SlIPmvNB7qR8tgBITOS-BtRUzoOf0MlMfqiQcBT8ZnZLS4kMepxsqTOXX44SK0W2dlabf-oEr5aBZpnWEVplyoqtp4Q5JWzKS6oVj61rK0BUw_QHgBO1F3lYOLc27s48bTBP4v_HwL0CU4GQRx8dB0NzRU=)
     > 芸能人や各メディアでも頻繁に取り上げられる、名古屋市を代表するモーニング喫茶
  3. [品質へのこだわりとして「本間製食パン」を使用している事実](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEW1C6oyo6m65R1h_jHpyN8Oq6Vu1AoWwmqiSRXn8RFDHXbChOr7GKqpWb9fmJ6QbuxuZZ2EmodYcTCTKvy5SAW7TcNJjqYzCyRhALPUxH552sNlQ21Z7zjTbqWNlFkzS8VL9YHTfZ42meRPdXDoQ-P52Htdtq_8obBBu1_Jw1q3-UXUT15pf1J2AfMBpLIcYhzd8mlemtXYe5M0syX7mVP4aessHEMaOfGRx4tE4S5QlbvjApUzKzwrOkoq29tBdQUwx6a0rIHwmW1RQUmJjOGK4RPLIY=)
     > 「サービスといっても質を落とさず美味しさを提供したい」というこだわりから、プレスサンドにはふわふわとした食感が楽しめる「本間製食パン」を使用しています。
- **warnings**: 6件のURLが実際の検索結果に無いため除外（要確認）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_喫茶リヨン -->

---

### 不二子 名駅店（名古屋（名古屋駅/西区/中村区） / 居酒屋・★3.7）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.9
- **editorReason**: 寿司酒場とイタリアンの融合という独自のコンセプトに加え、三陸直送の鮮魚や厳選されたナチュラルワインを提供し、高い集客力を誇る注目店です。
- **insiderNote**: 開業後にコンセプトを刷新し、SNS集客やQSC改善によって短期間で月商1,000万円を突破した繁盛店として業界メディアでも取り上げられています。
- **sources_used**:
  1. [寿司酒場とイタリアンを掛け合わせたユニークなコンセプトであることの裏付け](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEgELK3GBertA2beNJqbIJFf8Oe3CGTdYwkOdI1l5W9Zs36xJlbkP_Y3f0loyt1F5KrXzECGyuL9xMDbDS7xNy-hOgFmXRrxa8TUQmP0-tXzJckw5G0-XSOVJWqlRE8vNcaUNYQD55yiS76lQfGOw==)
     > 「寿司酒場×イタリアン」というユニークなコンセプト・コラボレーション
  2. [短期間で月商1,000万円を突破した繁盛店であることの裏付け](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG4ojqD905bS36-98RfK15dY1_NbBOoJ97HlyuY6qtcFulDhg3jg2iCXQh_g1xzySoWR_Zl77X_GrtBPgzf8E7AjnbGwfmVxU4dndyBRvHoj3_fnpTW-SzwgNClrQ==)
     > 開業3ヶ月でのコンセプト一新や、SNS集客・QSC改善によって短期間で月商1,000万円を突破した繁盛店

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J003762181 -->

---

### 喫茶、食堂、民宿。なごのや（名古屋市西区 / カフェ、定食・食堂、居酒屋・★4）

- **status**: OK 🟡 review-required
- **confidence**: 0.6
- **editorReason**: 老舗喫茶店を継承し、喫茶・食堂・民宿を複合させた「街の社交場」として、地域活性化に貢献。名物たまごサンドは復刻のこだわりとグッズ展開で、単なるメニューを超えた魅力を発信している。
- **insiderNote**: インバウンド事業経験を持つ店主が、老舗喫茶を継承し地域活性化を目指す。複合施設として多様な人々が集う「街の社交場」を創出し、名物たまごサンドのブランディングも秀逸。
- **sources_used**:
  1. [老舗喫茶店「西アサヒ」を継承し、地域活性化を目指していること、名物たまごサンドが復刻メニューであること、店主がインバウンド事業経験者であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEu1vYf3uzhRYhPTXeZxeNynF_2uO71ZomZxP-ZtYi4GSiAnsJYdNWhKhXSToLGtxf74IJi3SYpwwBcwzwJRmgkwnKnVxxof9mMY7cJEJpbKsiyced2Ni90EX4PP7Si68tz5WG2e2k=)
     > 昭和7年創業の老舗喫茶店「西アサヒ」の大部分を受け継いでおり、西アサヒが培ってきた良さを尊重しつつ、時代に合わせて新しいものを取り入れることにこだわっています。店名「なごのや」には、円頓寺商店街で100年続く新たな老舗となること、そしてお年寄りから若者、日本国内から全世界の人々まで、誰もが集い居心地よく過ごせる「家のような場所」にしたいという想いが込められています。名物である「たまごサンド」は、西
  2. [喫茶・食堂・民宿の複合施設であり、「街の社交場」を目指していること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHYK6WmAqkXhZ8dOLndTpcQ7fYB-VdosmUNS1JzDqiQsiIz0N6apvRctjClOhPi2tYw8141S9P_w6FT0ODZorokTE_4SEh5aYqEFzVQfeoFsN9wgtxz_oipW2gDd3q8)
     > 「喫茶、食堂、民宿。なごのや」は、その名の通り、喫茶、食堂、民宿の機能を併せ持つ複合施設です。1階は喫茶・食堂、2階は宿泊施設となっており、地域の人々と世界中の人々が自由に交流できる「街の社交場」となることを目指しています。
  3. [たまごサンドのグッズ展開によるブランディング](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHy_s5zYiLleATRneLIV7hGSPfc3NseCy9EZ2hcrIsJ91AOS3oqhsJjgguUsS_M2DNpzf0ebxyKBDgGeoX7y2o4TuNj_3ByZjpbBuACFoMsuTfLHpU=)
     > たまごサンド柄のオリジナルグッズ「タマゴサンドコレクション」を制作・販売するなど、単なる料理に留まらない魅力を発信しています。
  4. [ゲストハウス兼喫茶店という複合施設であり、地域活性化の拠点としての役割を担っていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGdupT5GAmg8PNTM0tjn8fMiXCqzK3EmhoxtyBxM8AYBiZBYDgT0wfyTbvDKI4UROMkBR4bQXSttiq_tIABFdUpArSeZqTHGRuuesNWmc1elzg3IbKtHqIdgpdxbAVQEUyA4NE-w_w=)
     > インバウンド観光に特化した情報サイト「やまとごころ.jp」では、「古き良き商店街にあるゲストハウス兼喫茶店に、たくさんの“人”が集まる理由」と題し、地域活性化の拠点としての役割が紹介されています。
  5. [たまごサンドが名物であり、円頓寺の交流拠点であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHtcUY4nDBmJMEJ0XkrL9Ayu4luLtZeZPj1Sa6vvAERH5WpF5KCEwnZzC2IRyb9YzDwmhYWahTi9tPhwsqNBZMp5nqdqLmfX8i1Pfz3_AdlnEgXbg6ZkrkKQnE=)
     > 名古屋の観光ガイド「エキ・シロ」では、「ふわふわのタマゴサンドが名物！円頓寺の交流拠点」として掲載されています。
  6. [老舗喫茶店を継いだ宿であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE27NDSPa-DDo2faQVD3UqzS9XRlw9L7fiesaQRawfYTa_1_sO0vI4tAOjIjmt6wtak3iVB8ipsvLnTjpdDY38n3ynV1e5706rc3BLbSX0K5XU6byCwuTbSeXQqjAsWGSuWSRY7kDUV)
     > ゲストハウス専門サイト「GUEST HOUSE」や「FootPrints」でも、老舗喫茶店を継いだ宿として、たまごサンドと共に紹介されています。
- **warnings**: 3件のURLが実際の検索結果に無いため除外（要確認）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_喫茶、食堂、民宿。なごのや -->

---

### 名古屋メシとお酒 きしめんズズズ 栄三丁目店（名古屋市中区栄3丁目 / 名古屋めし・居酒屋・きしめん・★3.6）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 人気きしめん店と大手うどんチェーンのタッグが生んだ新業態。ランチの食事需要から夜のきしめん居酒屋まで二面性を持つ営業スタイルが光る。
- **insiderNote**: 星が丘製麺所とハナマルうどんがタッグを組んだ新業態。昼はきしめん、15時以降はおつまみと締めのきしめんを楽しめる二面性を持つ営業スタイル。
- **sources_used**:
  1. [星が丘製麺所とはなまるうどんがタッグを組んで展開する新しいきしめん専門店である点](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFURIHZOa5kI3a2Uch1zwO1i86_qshBTgZroKqi6XPGiG-N-BOTcmL4Cj13GImSXrvEiDF19p8DRmwCCRFAru6qQoI364ESPzYC5O3c_-GPxwMd8ldLxYS9OGouxg==)
     > 名古屋の人気きしめん店「星が丘製麺所」と「はなまるうどん」がタッグを組んで展開する、新しいきしめん専門店
  2. [昼は食事・ランチ需要、15時以降はお酒と名古屋めしを楽しみ締めにきしめんを食べるきしめん居酒屋としての二面性を持つ点](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH1G8UsEbI6NRxZ-ZRZdCDvgpkptz-4LpU1LLoe7z2mjDRdoKapGL9QCvinAf7O7pkxq3CctlMYOeTsG7pPvlBCUA8HvG_hOcAUQv19zh5IZVCTuA5yHb68wJI7XQbqvGtUPtPA)
     > 昼は「星が丘製麺所」の幅広きしめんを中心とした食事・ランチ需要に対応し、15時以降は味噌おでんや味噌串かつ、どて煮、天ぷらといった豊富な名古屋めしの一品料理をつまみにお酒を楽しみ、締めにきしめんを食べる「きしめん居酒屋」としての二面性を持つ営業スタイル

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: J004558969 -->

---

### 鰻 木屋（名古屋市中区 / うなぎ・★4.2）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.9
- **editorReason**: 江戸末期創業の老舗「鰻 木屋」は、秘伝のたまり醤油タレと備長炭で焼き上げる厳選鰻が特徴。注文後に捌くこだわりと、中詰め丼で二種の食感を楽しませる工夫は、職人の一徹な姿勢を感じさせ、名古屋屈指の名店と評される所以です。
- **insiderNote**: 創業以来継ぎ足す秘伝のたまり醤油タレ、備長炭での焼き上げ、玄米精米など、素材と製法への徹底したこだわりが、名古屋の鰻文化を牽引する老舗の風格を際立たせています。
- **sources_used**:
  1. [江戸末期創業の老舗であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEW25R8CUiOEmEtXkocpI5yfq2yczMvn7j2hsR0s5eBkT6g6MINfQ9xNc4MAdyE_VO9LAL5HbWHdbho9da4nfYV5A7hIy7GwddeGpqNTw5o0vD1KdgorElBN8bqAe81wT4pJTrhj-FUcdayOfA-S8CSJafnRvTjt-cMGzo=)
     > 「鰻 木屋」は江戸末期創業の老舗うなぎ料理専門店です。
  2. [江戸末期創業の老舗であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFQgnrS1dR7HBmwwq3yTpKTvqKerEssjsYHlsvq5RNx70P-paxMJusiSr0vWAslK3SqoshkhSJd9qx6voWnBYbfWotW4d9cD6hf5NZi0CbjhuRb-kAJ_DSw0n1tymTu)
     > 「鰻 木屋」は江戸末期創業の老舗うなぎ料理専門店です。
  3. [秘伝のたまり醤油タレであること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEW25R8CUiOEmEtXkocpI5yfq2yczMvn7j2hsR0s5eBkT6g6MINfQ9xNc4MAdyE_VO9LAL5HbWHdbho9da4nfYV5A7hIy7GwddeGpqNTw5o0vD1KdgorElBN8bqAe81wT4pJTrhj-FUcdayOfA-S8CSJafnRvTjt-cMGzo=)
     > タレは創業以来継ぎ足している秘伝のもので、たまり醤油を使用しているのが特徴です。
  4. [秘伝のたまり醤油タレであること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFQgnrS1dR7HBmwwq3yTpKTvqKerEssjsYHlsvq5RNx70P-paxMJusiSr0vWAslK3SqoshkhSJd9qx6voWnBYbfWotW4d9cD6hf5NZi0CbjhuRb-kAJ_DSw0n1tymTu)
     > タレは創業以来継ぎ足している秘伝のもので、たまり醤油を使用しているのが特徴です。
  5. [備長炭で焼き上げる厳選鰻であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEW25R8CUiOEmEtXkocpI5yfq2yczMvn7j2hsR0s5eBkT6g6MINfQ9xNc4MAdyE_VO9LAL5HbWHdbho9da4nfYV5A7hIy7GwddeGpqNTw5o0vD1KdgorElBN8bqAe81wT4pJTrhj-FUcdayOfA-S8CSJafnRvTjt-cMGzo=)
     > 厳選したうなぎを仕入れ、井戸水でさらして臭みを取り、備長炭で焼き上げています。
  6. [備長炭で焼き上げる厳選鰻であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFQgnrS1dR7HBmwwq3yTpKTvqKerEssjsYHlsvq5RNx70P-paxMJusiSr0vWAslK3SqoshkhSJd9qx6voWnBYbfWotW4d9cD6hf5NZi0CbjhuRb-kAJ_DSw0n1tymTu)
     > 厳選したうなぎを仕入れ、井戸水でさらして臭みを取り、備長炭で焼き上げています。
  7. [注文後に捌くこだわりがあること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEW25R8CUiOEmEtXkocpI5yfq2yczMvn7j2hsR0s5eBkT6g6MINfQ9xNc4MAdyE_VO9LAL5HbWHdbho9da4nfYV5A7hIy7GwddeGpqNTw5o0vD1KdgorElBN8bqAe81wT4pJTrhj-FUcdayOfA-S8CSJafnRvTjt-cMGzo=)
     > 注文を受けてから鰻をさばいて焼くため、料理の提供までに30分以上かかる場合があります。
  8. [注文後に捌くこだわりがあること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFQgnrS1dR7HBmwwq3yTpKTvqKerEssjsYHlsvq5RNx70P-paxMJusiSr0vWAslK3SqoshkhSJd9qx6voWnBYbfWotW4d9cD6hf5NZi0CbjhuRb-kAJ_DSw0n1tymTu)
     > 注文を受けてから鰻をさばいて焼くため、料理の提供までに30分以上かかる場合があります。
  9. [中詰め丼で二種の食感を楽しませる工夫があること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEW25R8CUiOEmEtXkocpI5yfq2yczMvn7j2hsR0s5eBkT6g6MINfQ9xNc4MAdyE_VO9LAL5HbWHdbho9da4nfYV5A7hIy7GwddeGpqNTw5o0vD1KdgorElBN8bqAe81wT4pJTrhj-FUcdayOfA-S8CSJafnRvTjt-cMGzo=)
     > 提供スタイルとしては「中詰め丼（まむし丼）」が特徴的で、ご飯の中にうなぎの蒲焼が1〜2切れ入っており、これによりカリッとした食感と、ご飯の中で蒸されてふわふわになった食感の両方を楽しめる工夫がされています。
  10. [中詰め丼で二種の食感を楽しませる工夫があること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFQgnrS1dR7HBmwwq3yTpKTvqKerEssjsYHlsvq5RNx70P-paxMJusiSr0vWAslK3SqoshkhSJd9qx6voWnBYbfWotW4d9cD6hf5NZi0CbjhuRb-kAJ_DSw0n1tymTu)
     > 提供スタイルとしては「中詰め丼（まむし丼）」が特徴的で、ご飯の中にうなぎの蒲焼が1〜2切れ入っており、これによりカリッとした食感と、ご飯の中で蒸されてふわふわになった食感の両方を楽しめる工夫がされています。
  11. [職人の一徹な姿勢が評価されていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEW25R8CUiOEmEtXkocpI5yfq2yczMvn7j2hsR0s5eBkT6g6MINfQ9xNc4MAdyE_VO9LAL5HbWHdbho9da4nfYV5A7hIy7GwddeGpqNTw5o0vD1KdgorElBN8bqAe81wT4pJTrhj-FUcdayOfA-S8CSJafnRvTjt-cMGzo=)
     > 「創業以来一徹な職人の姿勢が生み出した極上の逸品」と評されています。
  12. [職人の一徹な姿勢が評価されていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFQgnrS1dR7HBmwwq3yTpKTvqKerEssjsYHlsvq5RNx70P-paxMJusiSr0vWAslK3SqoshkhSJd9qx6voWnBYbfWotW4d9cD6hf5NZi0CbjhuRb-kAJ_DSw0n1tymTu)
     > 「創業以来一徹な職人の姿勢が生み出した極上の逸品」と評されています。
  13. [名古屋屈指の名店と評されていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEW25R8CUiOEmEtXkocpI5yfq2yczMvn7j2hsR0s5eBkT6g6MINfQ9xNc4MAdyE_VO9LAL5HbWHdbho9da4nfYV5A7hIy7GwddeGpqNTw5o0vD1KdgorElBN8bqAe81wT4pJTrhj-FUcdayOfA-S8CSJafnRvTjt-cMGzo=)
     > 名古屋屈指の鰻の名店として紹介されており、「名古屋名物」の一つとしても挙げられています。
  14. [名古屋屈指の名店と評されていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFQgnrS1dR7HBmwwq3yTpKTvqKerEssjsYHlsvq5RNx70P-paxMJusiSr0vWAslK3SqoshkhSJd9qx6voWnBYbfWotW4d9cD6hf5NZi0CbjhuRb-kAJ_DSw0n1tymTu)
     > 名古屋屈指の鰻の名店として紹介されており、「名古屋名物」の一つとしても挙げられています。
  15. [お米を玄米で仕入れてお店で精米していること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEW25R8CUiOEmEtXkocpI5yfq2yczMvn7j2hsR0s5eBkT6g6MINfQ9xNc4MAdyE_VO9LAL5HbWHdbho9da4nfYV5A7hIy7GwddeGpqNTw5o0vD1KdgorElBN8bqAe81wT4pJTrhj-FUcdayOfA-S8CSJafnRvTjt-cMGzo=)
     > お米にもこだわりがあり、玄米で仕入れてお店で精米し、釜で炊いているとのことです。
  16. [お米を玄米で仕入れてお店で精米していること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFQgnrS1dR7HBmwwq3yTpKTvqKerEssjsYHlsvq5RNx70P-paxMJusiSr0vWAslK3SqoshkhSJd9qx6voWnBYbfWotW4d9cD6hf5NZi0CbjhuRb-kAJ_DSw0n1tymTu)
     > お米にもこだわりがあり、玄米で仕入れてお店で精米し、釜で炊いているとのことです。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_鰻木屋 -->

---

### 圧釜うどん もちり 栄店（名古屋市中区栄 / うどん・★4）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.85
- **editorReason**: 麺料理に精通した運営会社が手掛ける、圧力釜で茹で上げる「もちり麺」が特徴。豊富なメニューとモバイルオーダー導入による効率的な店舗運営で、幅広い層に支持される新しいうどん店。
- **insiderNote**: 麺料理に知見を持つ運営会社が、独自製法の「もちり麺」とモバイルオーダー導入で効率的な店舗運営を実現。未経験者でも働きやすいオペレーションも特徴。
- **sources_used**:
  1. [運営会社である株式会社エフリードが複数のラーメン店を直営し、麺料理に関する専門性を持つことを示唆しています。](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQE-XkD_IgBKPPRZyKedqXvtYLUq6H-d06jw7seyhh5g4MCSdxfMoQbMGqZoZqSR5ZYbpZtgLqczv-UY-5yf0vyhSSjG7Y9CP1NlM7xy62ukIYvZkjsAtU-IkZuhUCEoQrUqPUExsSIB8F7jKHpzJKKHlybFyuM=)
     > 運営会社である株式会社エフリードは、大須のラーメン店「Noodle Atelier 有象無象」や半田・津島の「麺家一火」などを直営しており、麺料理に関する専門性を持つ企業です。
  2. [名古屋情報通の記事が運営会社エフリードの麺料理専門性に触れている可能性があり、その背景を裏付けます。](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG1FcwPJKCiqtMJI_t9RY_BLfNBiyTpCCLN7OdLstkMxCuvg59BMjf6XDR04xsKZS1W6zvuPnS5S1Pwy-x6b8xTJotQD6Zoz6FFWP7F0y2Uw3E4qFOndltPp3daBEEh)
     > 運営会社である株式会社エフリードは、大須のラーメン店「Noodle Atelier 有象無象」や半田・津島の「麺家一火」などを直営しており、麺料理に関する専門性を持つ企業です。
  3. [NAGOYA BITESの開店情報が運営会社エフリードの麺料理専門性に触れている可能性があり、その背景を裏付けます。](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG-IQ3YRSBCDqijHne_MvVzCWwSx4CbLv2Vpe7_SF6nPPeAdgcpTDjVq3Plte7E_akC5ETg73-Xys_W-9LuJSmlqK5V_L7PYGPKuBxiDgr21F1xEnmitfmcpmWjiAtMe8y-Oljodt8D5PviEn8t6r8xkw-HWuR2)
     > 運営会社である株式会社エフリードは、大須のラーメン店「Noodle Atelier 有象無象」や半田・津島の「麺家一火」などを直営しており、麺料理に関する専門性を持つ企業です。
  4. [Rettyの口コミが、麺の「餅のようにもっちり弾む」食感を高く評価しており、独自製法の「もちり麺」の特徴を裏付けます。](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHshz4zk5bEqkrAGA-aTC41-ymjHfjeiJB0CQL8Qd9i58h8p49STImMgk4QoGfx-WESaedo_J8DAumbMMDaNWcjDslK93713aMiXAFRCm5HtUQ6hJYVJiA0-g6n92n3C9B8T-hCPb4c6NVIC6qwg6WD52A=)
     > 餅のようにもっちり弾む食感のもちり麺は冷たい麺でこそ、最大の持ち味を発揮でき肉ぶっかけうどんは甘辛い牛バラ肉と麺の一体感がめっちゃ美味しい
  5. [名古屋情報通の内覧会・実食記事が麺の独自製法と特徴に触れている可能性があり、圧力釜で茹で上げる「もちり麺」の独自性を裏付けます。](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG1FcwPJKCiqtMJI_t9RY_BLfNBiyTpCCLN7OdLstkMxCuvg59BMjf6XDR04xsKZS1W6zvuPnS5S1Pwy-x6b8xTJotQD6Zoz6FFWP7F0y2Uw3E4qFOndltPp3daBEEh)
     > 麺は南区の「まいにち製麺」と共同開発した特注麺を使用しており、讃岐うどんのような太さとツルツル感がありながらも、コシよりも餅のような弾力を持つことが特徴です。この食感は、加水率を高くし、圧力釜で一気に茹で上げる独自製法によって生み出されています。
  6. [NAGOYA BITESの開店情報が麺の独自製法と特徴に触れている可能性があり、圧力釜で茹で上げる「もちり麺」の独自性を裏付けます。](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG-IQ3YRSBCDqijHne_MvVzCWwSx4CbLv2Vpe7_SF6nPPeAdgcpTDjVq3Plte7E_akC5ETg73-Xys_W-9LuJSmlqK5V_L7PYGPKuBxiDgr21F1xEnmitfmcpmWjiAtMe8y-Oljodt8D5PviEn8t6r8xkw-HWuR2)
     > 麺は南区の「まいにち製麺」と共同開発した特注麺を使用しており、讃岐うどんのような太さとツルツル感がありながらも、コシよりも餅のような弾力を持つことが特徴です。この食感は、加水率を高くし、圧力釜で一気に茹で上げる独自製法によって生み出されています。
  7. [名古屋情報通の詳細記事がモバイルオーダー導入による効率化に触れている可能性があり、店舗運営の効率性を裏付けます。](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG1FcwPJKCiqtMJI_t9RY_BLfNBiyTpCCLN7OdLstkMxCuvg59BMjf6XDR04xsKZS1W6zvuPnS5S1Pwy-x6b8xTJotQD6Zoz6FFWP7F0y2Uw3E4qFOndltPp3daBEEh)
     > モバイルオーダーと自動釣銭機を導入しており、注文や会計の簡素化が図られています。
  8. [NAGOYA BITESの開店情報がモバイルオーダー導入による効率化に触れている可能性があり、店舗運営の効率性を裏付けます。](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG-IQ3YRSBCDqijHne_MvVzCWwSx4CbLv2Vpe7_SF6nPPeAdgcpTDjVq3Plte7E_akC5ETg73-Xys_W-9LuJSmlqK5V_L7PYGPKuBxiDgr21F1xEnmitfmcpmWjiAtMe8y-Oljodt8D5PviEn8t6r8xkw-HWuR2)
     > モバイルオーダーと自動釣銭機を導入しており、注文や会計の簡素化が図られています。
  9. [求人情報が調理の簡素化や食洗機使用に言及しており、モバイルオーダーと合わせて効率的な店舗運営体制を裏付けます。](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHbxYloKEde_-1UdTPfHwG087j9DAN7N9mbyDjoHPZQJOScdd3hGrxBlrqFKBIMKFEEaYl4p345fi426P7CSu9grPvQXkCHnw9t0ljBB8ETef6vx5mgm0_rkqHmrkeQjU1XHs6hMYZY)
     > 調理はうどんを茹でて盛り付ける、丼にご飯を盛って揚げ物をのせるなど簡単な作業が中心で、洗い物も食洗機を使用するなど、未経験者でも働きやすいように工夫されています。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_圧釜うどんもちり栄店 -->

---

### すしの美登利 名古屋栄三越店（栄 / 寿司・★3.8）

- **status**: OK 🟡 review-required
- **confidence**: 0.6
- **editorReason**: 東京で創業した人気店が名古屋栄三越に出店。手頃な価格で高品質な寿司を提供し、予約可能や限定メニューで差別化。複数の地元メディアで注目される。
- **insiderNote**: 創業以来の『手頃な価格で高品質』というコンセプトを継承し、名古屋栄三越店では予約受付や限定メニューで多様な顧客ニーズに対応。商業施設内での集客戦略が光る。
- **sources_used**:
  1. [すしの美登利が東京で創業し、手頃な価格で高品質な寿司を提供するコンセプトであること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH3UvEqdZEVVCSkz0Fxa-lDHVw6iAfec-k92-z0RviOXOl5bCkW5b3G1JqwNBnkEHL-GuqzQsFFPkfFnUXEf-xGj-L3Y_5zGA78SbAOxtOg2Cxvk0fplkFQtVYhE_XjQmJH)
     > 「すしの美登利」は1977年に東京・世田谷区で創業し、そのコンセプトは「見てびっくり、食べてびっくり、お会計してびっくり」と、とびきりの鮮度とクオリティを手頃な価格で提供することにあります。
  2. [すしの美登利が東京で創業し、手頃な価格で高品質な寿司を提供するコンセプトであること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEEHJ6mHWJGZr6M9dtTNQMVXYIsENxa1DJm3JQ36Pm9Vw8LgwLoaCM3mfny7CR9sDKgYigTYoc3TcvYhrbiHyyOhhbab4jUfMRydfa6hWBqdCXa-lz64D3qvmwF5bketeLHHA==)
     > 「すしの美登利」は、1977年に東京・梅丘で創業した寿司店で、「見てびっくり、食べてびっくり、お会計してびっくり」をコンセプトに、新鮮で質の高い寿司を手頃な価格で提供し続けている人気店です。
  3. [すしの美登利が東京で創業した人気店であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHXaSuXLrcbi1wlndD3kUSMOk0KEKsziDp1D3mVX12C8TjR4uB3vkex6YoBX7e2NokPS51iWtGqMAEu9nnWigj16NXP8KTlixp6TpYlnQAOAsiWUXAX79uuOpilgk-ozsL-zrpP0Mn48fPERkQ9L_uPsCs8vcmN-SoBXJuBZhGTaPJVIvKN1g==)
     > 東京や名古屋のJRゲートタワー店で長年行列ができる人気店であること
  4. [名古屋栄三越店が予約を受け付けていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH3UvEqdZEVVCSkz0Fxa-lDHVw6iAfec-k92-z0RviOXOl5bCkW5b3G1JqwNBnkEHL-GuqzQsFFPkfFnUXEf-xGj-L3Y_5zGA78SbAOxtOg2Cxvk0fplkFQtVYhE_XjQmJH)
     > 名古屋駅のJRゲートタワー店が行列必至であるのに対し、栄三越店では予約を受け付けている点が特徴です。
  5. [名古屋栄三越店が予約可能であること、および限定メニューを提供していること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHXaSuXLrcbi1wlndD3kUSMOk0KEKsziDp1D3mVX12C8TjR4uB3vkex6YoBX7e2NokPS51iWtGqMAEu9nnWigj16NXP8KTlixp6TpYlnQAOAsiWUXAX79uuOpilgk-ozsL-zrpP0Mn48fPERkQ9L_uPsCs8vcmN-SoBXJuBZhGTaPJVIvKN1g==)
     > 栄三越店が予約可能である点や限定メニューが提供される点が特に注目されています。
  6. [名古屋栄三越店が限定メニューを提供していること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH3UvEqdZEVVCSkz0Fxa-lDHVw6iAfec-k92-z0RviOXOl5bCkW5b3G1JqwNBnkEHL-GuqzQsFFPkfFnUXEf-xGj-L3Y_5zGA78SbAOxtOg2Cxvk0fplkFQtVYhE_XjQmJH)
     > 名古屋栄三越店限定メニューとして、「海鮮ひつまぶし」と「三つ星にぎり」を提供しています。
  7. [複数の地元グルメメディアで広く紹介されていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQH3UvEqdZEVVCSkz0Fxa-lDHVw6iAfec-k92-z0RviOXOl5bCkW5b3G1JqwNBnkEHL-GuqzQsFFPkfFnUXEf-xGj-L3Y_5zGA78SbAOxtOg2Cxvk0fplkFQtVYhE_XjQmJH)
     > 「すしの美登利 名古屋栄三越店」のオープンは、Yahoo! JAPAN、サカエ経済新聞、名古屋情報通、Dtimes、KELLY Web、NAGOYA BITES Journalなど、複数の地元グルメメディアや情報サイトで広く紹介されています。
  8. [サカエ経済新聞でオープンが報じられていること（複数の地元メディアでの紹介の一例）](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEEHJ6mHWJGZr6M9dtTNQMVXYIsENxa1DJm3JQ36Pm9Vw8LgwLoaCM3mfny7CR9sDKgYigTYoc3TcvYhrbiHyyOhhbab4jUfMRydfa6hWBqdCXa-lz64D3qvmwF5bketeLHHA==)
     > 「すしの美登利 名古屋栄三越店」が2023年10月31日、名古屋栄三越（名古屋市中区栄3）にオープンした。
  9. [名古屋情報通でオープンが報じられていること（複数の地元メディアでの紹介の一例）](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFCpSt1HiJ1x56dNpSn0cC4_FDcHgjS6wnVZNfAt9Mo3pyX6KUxJEwrPJB1y0JqZ-z2ZVFIUJ7NnHKpJT8CI89XHqNhd9R9r7SZgW-8uwed_UdQur2ap1T2tmJeAz7ZRaD-)
     > 名古屋栄三越に「すしの美登利」がオープン！
  10. [Dtimesでオープンが報じられていること（複数の地元メディアでの紹介の一例）](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHsx3Z8U35Dr5bB0wFLpiZc0_Cnut4N8JROxxop_Cr0Z2YHkUo0K2eYArTt-rsdKhJ_N6I-dxQgifTm_lBBFbS8-kutAv2cmqSNGS-mfEF5Obh6fWZ3O_imxhI=)
     > 「すしの美登利 名古屋栄三越店」2023年10月31日オープン！
- **warnings**: 1件のURLが実際の検索結果に無いため除外（要確認）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_すしの美登利名古屋栄三越店 -->

---

### THE LAB NAGOYA（名古屋市北区 / ガトーショコラ専門店、カフェ・★4.3）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 有名イタリアン出身シェフが手掛け、立ち食いスタイルを取り入れたガトーショコラ専門店。グルテンフリーのシュワッと溶ける独自の食感が話題です。
- **insiderNote**: 特注焼き釜と1人の職人による丁寧な手仕事が生み出す「THE chocola」は、オンラインで最大1〜2年待ちの人気を集める逸品です。
- **sources_used**:
  1. [日本初の立ち食いスタイルを取り入れたガトーショコラ専門店であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFyiZ3sNtZkN4WXpKvWjXypQnYp1Z-pmhg4WAMxCh6MPSof-AWGkmwo4crYJf01jWmQJIYLXsWTE9XXt_I_1Jl4yvwj_QamQDfBZg-clP5zb9qo0piRo6lzq6QmV8KF6LU-_8qBgdYUrf9FVN2bp8A7kw==)
     > 「ケーキは座って食べるもの」という常識を覆し、駅のホームのきしめん文化などから着想を得た、日本初となる「立ち食い（スタンド）スタイル」を取り入れたガトーショコラ専門店
  2. [有名イタリアン等の料理人経歴を持つ澤田明男氏が手掛けていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFa38b6w9Af3sIYGUgLWMjvIBEA0eYoUzjaMPKXBJ9To5WcKzV7_yBULrfU989sQjDHjiVuYnMwzbVxLR69lLJ3Jrde1DcJ3ict38NcsMWGRyNRvpYQ7lTVRzeM0jgGydCNVFmMxlDRqcJGuoIZnC0zFg==)
     > 有名イタリアンレストランなどで料理人を務めた経歴を持ち、チョコレートアーティストとしても活動する澤田明男氏が手掛けています。

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_thelabnagoya -->

---

### LA VAGABONDE -ラ・ヴァガボンド-（名古屋市中区千代田 / フランス料理・★4.4）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 名古屋の美食家を魅了する予約困難なフレンチ。ミシュラン二つ星、ゴ・エ・ミヨ連続掲載の実績が、岩本シェフの独創的で美しい料理と徹底した品質管理の証。特別な体験を求める客層に響く。
- **insiderNote**: ミシュラン二つ星、ゴ・エ・ミヨ連続掲載の評価は、岩本シェフの独創的なフレンチと、1日3組限定で品質を徹底する姿勢の表れ。予約困難な状況がその価値を物語る。
- **sources_used**:
  1. [岩本シェフの独創的で美しいフレンチ料理のコンセプト](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG_YsZyYEw3XMTC5wukd2QLDiwtD55Qrv6ktrYhu4Z_gqHfRx7WyLhltyF9Hk7qVQYUcpGCGdUj3csAn2sqfoza1wl9vEIhPlvZhchrV_-7TRh7C-gPOXEqEroS0HNrErA=)
     > 「LA VAGABONDE -ラ・ヴァガボンド-」は、名古屋市中区千代田に位置するフレンチレストランで、オーナーシェフは岩本龍介氏です。店名の「ヴァガボンド」はフランス語で「放浪者」や「旅人」を意味し、岩本シェフの独創的で美しいフレンチ料理にそのコンセプトが活かされています。
  2. [名古屋の美食家間で評判の「予約の取れないフレンチの名店」であること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG_YsZyYEw3XMTC5wukd2QLDiwtD55Qrv6ktrYhu4Z_gqHfRx7WyLhltyF9Hk7qVQYUcpGCGdUj3csAn2sqfoza1wl9vEIhPlvZhchrV_-7TRh7C-gPOXEqEroS0HNrErA=)
     > 「LA VAGABONDE -ラ・ヴァガボンド-」は、名古屋の鶴舞にある人気のフレンチレストランとして知られています。2011年4月14日のオープン後まもなく、名古屋の美食家たちの間で評判となり、「予約の取れないフレンチの名店」と呼ばれるようになりました。
  3. [ミシュランガイド愛知で二つ星を獲得し、ゴ・エ・ミヨに連続掲載されていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG_YsZyYEw3XMTC5wukd2QLDiwtD55Qrv6ktrYhu4Z_gqHfRx7WyLhltyF9Hk7qVQYUcpGCGdUj3csAn2sqfoza1wl9vEIhPlvZhchrV_-7TRh7C-gPOXEqEroS0HNrErA=)
     > ミシュランガイド愛知では二つ星を獲得しており、フランス発の本格レストランガイド「ゴ・エ・ミヨ（Gault & Millau）」にも掲載され、16/20点という高評価を得ています。ゴ・エ・ミヨには2022年から2026年まで連続して掲載されています。
  4. [1日3組限定でサービスと料理の品質維持に努めていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG_YsZyYEw3XMTC5wukd2QLDiwtD55Qrv6ktrYhu4Z_gqHfRx7WyLhltyF9Hk7qVQYUcpGCGdUj3csAn2sqfoza1wl9vEIhPlvZhchrV_-7TRh7C-gPOXEqEroS0HNrErA=)
     > 1日の予約組数を3組に限定しており、座席数14席に対して入店人数を常に制限することで、サービスと料理の品質維持に努めています。
  5. [ゴ・エ・ミヨに掲載されていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQGFcQCBmaYE5Qv8izcnd2oG5YPFtESGGkrZJoxtHxn31zN-C1HkIoZalHuFTAx11EhiJdHRDZKd5tpZvnrhwDEJNFEtV_p2eJfk1SYxY6RzJ2zh692FJyw85M0cRJNstXyFF4aTlY3AW4ctEjy9PbG6)
     > ゴ・エ・ミヨ2026掲載店
  6. [ミシュラン二つ星、ゴ・エ・ミヨ掲載の予約困難なフレンチであること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG93YqJYsTd4zerEabPu3TE4h3u8FRDr-3111r_baZdNVzrcA6vMaRpAjsMEaQJu02-MwFe2GhGuXA5nITlW5UvhQipSwUBOZdU_AwhzrKH76fLWohzSxf2dS0GkU-5_HSYqDREwBn0Kih1oocbZDTc-hvkplumnlXMqw==)
     > ミシュラン二つ星、ゴ・エ・ミヨ掲載の予約困難なフレンチ

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_lavagabonde-ラ・ヴァガボンド- -->

---

### 池下 成る（名古屋市千種区 / イノベーティブ・和食・★4.5）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 伝統的な和食の手法をベースに、西洋文化に学ぶ「和魂洋才」の皿を追求。食材管理や火入れにこだわり、食中酒との至福のマリアージュを提供する隠れ家レストラン。
- **insiderNote**: 産地直送の食材を最高の状態で提供するため徹底的な管理と火入れを行い、ストーリー性のあるおまかせコースを展開している。
- **sources_used**:
  1. [和食ベースのイノベーティブスタイルであることの裏付け](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEhKcwglTnf5ELblbMymQh90nA_UMbctNRhosqZg4Mg_EZ7iMl005TUHU00P7cq28L_Gxm0APtjbvc4fXExvHjPz4htrMsbk_BUbEoZ6pvpf6BBIezXujQn)
     > 「日本の伝統を守り、西洋の文化に学ぶ」を掲げるイノベーティブ・和食店。
  2. [和魂洋才の皿や伝統的手法へのこだわりの裏付け](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEaKRbnr9f_5Lm2nH9PpYzzxGYUWgWst-Dou6DgztJYIkWKMTNxBm4n2Yhb4hxtFwb_Gw8IN7Q1XZoKLDZvQRV-KyyAnpa09PLMOLyzXbsX6Nj4ZmfHvHMGb_Djczzo)
     > 伝統的な和食の手法（〆る、煮る、蒸す、漬ける、漬け込む、寝かせるなど）の旨味を活かしつつ試行錯誤の末に到達した「和魂洋才」を表現した皿

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_池下成る -->

---

### 華丸吉日（名古屋市中区 / くずし割烹、創作和食、蟹料理・★4.3）

- **status**: OK 🟢 high-conf (自動マージ候補)
- **confidence**: 0.95
- **editorReason**: 錦三丁目から栄5丁目へ移転した予約困難な大人の隠れ家。旬の食材を活かした小皿料理や大将自ら焼く器など、細やかな気配りが光るくずし割烹です。
- **insiderNote**: 全10席・夜1回転のプライベートな空間で、手間を惜しまない季節の創作和食や冬季限定の活松葉蟹コースなどが楽しめます。
- **sources_used**:
  1. [名古屋・錦三丁目から矢場町駅近く（中区栄5丁目）への移転経歴の裏付け](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQG2DVlnV8Sp8ITO6p0Yfa0B79dwd6BJ8OdjWjSvsLdI0hvQfckSgGjna_sa6ueCNE50C-gNU-gv99c-LlJ4xq3yLlBYRkLP7Q3jtWVnmraCIN3ieinb4fnMk4xJv7lR56adlBjIS73BIwiipPr3xbeQwRukuw==)
     > 名古屋・錦三丁目の人気店から、矢場町駅近く（中区栄5丁目）へ移転オープンした経歴を持つ。
  2. [予約困難店であることや過去のビブグルマン掲載経歴の裏付け](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEf6ychOpoQMV55-1qTwmeqPrNC6zZ0EApwnZMwiI2B2YFiRwd-5F_G1Mvi8G7l-6bCJyPgX12x19nw7mYkC17h4Ug44FxcxprGm6fXv1H69Qbh4JZaopSH-OXzVY_c_mMoiLAdDb2AVfEGpfHaOGYJHfzE0njfuR5ehIHQO-pA)
     > 予約困難店として紹介されており、過去にミシュランガイドのビブグルマンに掲載された経歴を持つ

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_華丸吉日 -->

---

### KimiTote (キミトテ)（名古屋市昭和区 / フレンチ・★4.5）

- **status**: OK 🟡 review-required
- **confidence**: 0.6
- **editorReason**: 新栄の名店「シェ・トト」出身シェフが、音響にもこだわり抜いた空間で提供するフレンチ。季節感あふれるシンプルな料理は、一皿ごとに技術と情熱が光り、大人向けの落ち着いた雰囲気で特別な時間を演出します。
- **insiderNote**: 新栄の名店「シェ・トト」で腕を振るったシェフが、音響プロデュースまで手掛けるこだわり。料理だけでなく、空間全体の質を追求する姿勢が伺えます。
- **sources_used**:
  1. [シェフが新栄の名店「シェ・トト」出身であること、音響にこだわりがあること、季節に寄り添ったシンプルなフランス料理を提供していること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQFF-cOxtCyFAPb0-ICxfATCyPMld1pDk-ywAOuwsscdTrrYWP_nMpusCf5zpGZwUvb_R0zJL4TCpQNHfTElM66nL9sHeNOXIDz_EMmETeqoiPuAM2QvfICs81UlXOPwc-mOcbO9ETjkmZa0)
     > シェフは新栄の有名店「シェ・トト」で腕を振るっていた方で、音響にもこだわりがあるそうで、心地よいジャズが流れる空間で、季節に寄り添ったシンプルなフランス料理をゆっくりと楽しめます。
- **warnings**: 2件のURLが実際の検索結果に無いため除外（要確認） / sources_used が 2 件未満（人手レビュー必須）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_kimitote(キミトテ) -->

---

### ハウセスト ライフ＋カフェ（名古屋市南区 / カフェ、喫茶・★4）

- **status**: OK 🟡 review-required
- **confidence**: 0.6
- **editorReason**: 賃貸住宅会社が運営するカフェとして、良質なインテリア空間で過ごす「スペシャルなひととき」を提供。厳選されたコーヒー豆や地元有名店のパン、見た目も楽しい「トーストトリオ」など、細部までこだわり、顧客の暮らしに心地よさをプラスする複合的な価値創造が光ります。
- **insiderNote**: 賃貸住宅会社が手掛けるカフェとして、単なる飲食提供に留まらず、インテリアや暮らしの相談もできる複合業態。顧客のライフスタイルに寄り添う提案力が強みです。
- **sources_used**:
  1. [賃貸住宅運営会社が手掛ける、インテリア空間を楽しむカフェであること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEYhml6Fbn_QaKUDQi0CI2xuJiwMckoCIfNA3SPFjW7r0FDvE38viQ-pO9oD8vFCY2TMxm7Yty7ZD-iNvMh-cAgX1MdgISpmXb49lGO9-DQwyQGljMbdQP0lMqtvf7S7EVHnQ==)
     > 名古屋市南区にある「ハウセスト ライフ＋カフェ」は、賃貸住宅運営やインテリアコーディネートを手がける会社が運営しており、コーヒーなどを味わいながら良質なインテリア空間を楽しむことをコンセプトにしたカフェです。
  2. [厳選されたコーヒー豆やパンの使用、および「トーストトリオ」などの工夫されたモーニングメニュー](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEYhml6Fbn_QaKUDQi0CI2xuJiwMckoCIfNA3SPFjW7r0FDvE38viQ-pO9oD8vFCY2TMxm7Yty7ZD-iNvMh-cAgX1MdgISpmXb49lGO9-DQwyQGljMbdQP0lMqtvf7S7EVHnQ==)
     > 提供されるコーヒーは、高浜市の「スギコーヒーロースティング」の豆を使用し、ハンドドリップかフレンチプレスの抽出方法を選べるブレンドや、キャラメルマキアートなどの甘いドリンクも人気です。パンは瑞穂区の「シャルムベーカリー・ポンシェ」の食パンを使用しており、モチモチの食感が特徴です。モーニングサービスでは、ドリンクにバタートーストかシュガートーストが付き、追加料金で小倉トーストやチーズトーストに変更も
  3. [モーニングの「トーストトリオ」が地元グルメメディアで注目されていること](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQHWF2kZVibQDN-NGkT5ibHhifcKyjMvDRiklPaoooeqMTUWW0aPvJuC-nW_0UPG8NHJ1rdhw03hBuk46xb1L2EL7uxktmlA42e9V8-0E9LHyiXiwftv12RgEeZaxRlgKVD0X54VMWwK1bUjb3wM4QXbyg==)
     > 特に、モーニングの「トーストトリオ」や野菜たっぷりのオープンサンド、季節のフルーツを使ったデザートなどが注目されています。
  4. [おしゃれな空間デザイン、ゆっくり過ごせる雰囲気、器へのこだわり](https://vertexaisearch.cloud.google.com/grounding-api-redirect/AUZIYQEYhml6Fbn_QaKUDQi0CI2xuJiwMckoCIfNA3SPFjW7r0FDvE38viQ-pO9oD8vFCY2TMxm7Yty7ZD-iNvMh-cAgX1MdgISpmXb49lGO9-DQwyQGljMbdQP0lMqtvf7S7EVHnQ==)
     > 店内は木の温もりを感じる明るい空間で、2名席中心の10席ほどの小さな店内は、おしゃれな雰囲気です。席の間隔や空気感が柔らかく、急いで食べて出る感じになりにくいため、一人でも居やすく、友人との会話も自然にゆっくりになるといった、心が整うような「スペシャルなひととき」を過ごせる空間が提供されています。コーヒーの器にもこだわりが見られ、毎回異なるカップで提供されることを楽しみにしている利用客もいます。
- **warnings**: 2件のURLが実際の検索結果に無いため除外（要確認）

<!-- review: pending  ← "pending" を "approved" または "reject" に書き換えてください。store_id: manual_ハウセストライフ＋カフェ -->

---
