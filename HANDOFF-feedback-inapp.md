# アプリ内フィードバック（Phase 2A 2026-11-30 → 2B〜2D 同日）
## 共通
- マスター `~/WorkSpace/pwa-rich-plan/feedback/`（README・`apply.py`・テスト雛形）。アプリ側は `lib/widgets/feedback/` の 3 ファイル＋`test/feedback_sheet_test.dart`、依存は package_info_plus（テストに flutter_localizations）
- ホーム右上 `FeedbackButton(app: '<LP の apps/ のフォルダ名>', appName: ...)` → ボトムシート（24h 返信・1 週間修正、本文に自動フォーカス）。実送信は 2A で 1 回確認済み
- ストア反映は各アプリの次回リリースで。ホームの見た目が変わるので、次回リリース時に store_shots（`--tags shots --update-goldens`）を撮り直す
## 組み込み済み（main へ push 済み）
- 2A（18 本）: it-passport eitango fp3 hisho-kentei igaku-anki iryo-jimu kaigo-fukushi kango-kokushi kanji-kentei kikenbutsu-otsu4 kuku-keisan mechanic-app menkyo-gakka nandoku-kanji rekishi-goro takken todofuken-kokki tourokuhanbaisha
- 2B（14 本）: AdAlarm car-quiz game-hitofude game-jintori game-typing-run game-idle-lab nanikiru gomi-no-hi quit-smoke shoronbun med-interview kyotsu-score kyotsu-countdown intro-quiz
  - CalmHero（gomi-no-hi・quit-smoke）に `actions` 引数を足した。AppBar の無いヘッダー（typing-run・idle-lab・kyotsu-countdown・intro-quiz）は見出しの Row 右端に白色で置いた
  - 全本 analyze は追加分の指摘なし（kyotsu-score は既存の integration_test 未導入エラー 4 件）。test は全通過（shots タグの golden は除外して確認。もともと条件付きで回すもの）
- 2C（10 本）: anger-log impulse-cooldown(wait) interval-timer(interval) posture-reminder urge-surf komemi meal-log(platelog) one-line-diary futari-mahjong game-kanji-battle(kanji-fusion)。括弧は LP の slug
  - CalmHero 5 本は gomi-no-hi と同じ actions 引数を追加。meal-log・one-line-diary・futari は見出し Row 右端、kanji-battle は _Hero を Stack にして右上。analyze 指摘 0・test 全通過
- 2D（6 本）: silent_camera(silent-camera) ai-kakeibo ippon-board(お題画面の AppBar) temoto-crm(CalmHero) offline-eigo(CalmHero) subscription-tracker(_Hero の Row)。silent_camera は保存先チップの行の右端・白。analyze は既存の info のみ・test 全通過
## 残り（いずれも条件待ち。2026-11-30 時点で次の子は立てていない）
- feat ブランチ中: game-tower(feat/onboarding)・woradi(feat/ui-redesign)・AI apps/medical_wordbook(feat/tip-jar) → main に戻ってから
- 他の子の未コミット HANDOFF.md あり: script-app・sleep-sound → コミットされてから。chobo・kakeibo・meishi は git 管理外で push 先なし
- 未公開で後回し: Kannou・AI apps/theater_practice（1.0.0+1、LP にストアリンク無し）。kotowaza-kids は Kids なので見送り（入れるなら保護者ゲートの奥）
- 手順の型: ファイル写し＋pub add を bash で、ヘッダー差し込みは手で（dart format は整形されていないファイルにかけない）。commit はパス指定で自分の分だけ。push 前に origin が先行していないか見る（silent_camera は 8 コミット遅れで rebase した）
