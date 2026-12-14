# HANDOFF — Gol ya Pooch Online (Telegram Mini App)

این فایل برای ادامه سریع کار در سیستم جدید و آشنا کردن ایجنت Antigravity با وضعیت فعلی پروژه نوشته شده است.

## ۱. مخزن و دیپلوی
- **GitHub Repo:** `https://github.com/alireza4064/gol-ya-pooch-online.git` (شاخه `main`)
- **نسخه لایو مینی‌اپ (GitHub Pages):** پوشه `docs/` به‌صورت Static روی GitHub Pages سرو می‌شود (`https://alireza4064.github.io/gol-ya-pooch-online/`).
- **توجه مهم:** تمام توسعه اخیر و نسخه فعال **Telegram Mini App** داخل پوشه **`docs/`** است (پوشه `public/` و `server.js` نسخه اولیه سرور-محور Node/WebSocket بوده‌اند و در نسخه Serverless گیت‌هاب پیجز استفاده نمی‌شوند).

## ۲. ساختار پوشه `docs/` (نسخه فعال)
- `docs/index.html` — ساختار صفحات کامل مطابق فلو APK (`Login → Main → Choose Mode → Table`) و overlayها
- `docs/style.css` — استایل دست‌کشیده کمیک/کاغذی (parchment)، لایوت پرتره و لایوت جدید فول‌اسکرین/لنداسکیپ ۱۶:۹ برای تلگرام
- `docs/app.js` — منطق UI، مدیریت اتاق، کارت‌های ویژه، press-and-hold card info overlay، دعوت ۱-کلیکه و auto-join از لینک دعوت
- `docs/p2p-engine.js` — موتور ارتباطی و صوتی کاملاً Serverless بدون مشکل NAT روی اینترنت موبایل (4G/5G):
  - سینک وضعیت اتاق و بازی با **MQTT-over-WSS** (EMQX / HiveMQ)
  - چت صوتی زنده با **MQTT-over-WSS G.711 μ-law voice relay** (جایگزین WebRTC شده تا روی موبایل ۱۰۰٪ پایدار باشد؛ امکان شنیدن صدای دیگران بدون روشن کردن میکروفون خود بازیکن فعال است)
- `docs/telegram.js` — یکپارچه‌سازی Telegram WebApp SDK:
  - خواندن خودکار نام کاربر از تلگرام (`initDataUnsafe.user`)
  - `tg.ready()`, `tg.expand()`, `requestFullscreen()`, `disableVerticalSwipes()`, `unlockOrientation()`
  - تنظیم رنگ هدر و پس‌زمینه (`#f6ecd7`)
  - Haptic Feedback و Closing Confirmation
  - اشتراک‌گذاری نیتیو تلگرام (`t.me/share/url`) و پشتیبانی از دیپ‌لینک `startapp` / `room`
- `docs/hands-svg.js` — رندر SVG دست‌ها با ابعاد و `aspect-ratio` صریح برای جلوگیری از collapse در موبایل
- `docs/sfx.js` — افکت‌های صوتی بازی
- `docs/assets/` — آواتارها، مسکات‌ها و تصاویر فشرده‌شده بازی
- `telegram-cover-640x360.png` — تصویر کاور ۶۴۰×۳۶۰ آماده برای آپلود در BotFather

## ۳. آخرین تغییرات انجام‌شده
1. یکپارچه‌سازی کامل Telegram Mini App SDK (`f717f04`)
2. دکمه دعوت ۱-کلیکه دوستان تلگرامی + ورود خودکار به اتاق از لینک دعوت + پولیش نسخه پرتره (`315e1d7`)
3. لایوت فول‌اسکرین/لنداسکیپ ۱۶:۹ مشابه APK + overlay اطلاعات کارت با نگه داشتن انگشت (`fc25862`)
4. افزودن کاور تلگرام (`telegram-cover-640x360.png`)

## ۴. نکات باز / کارهای احتمالی بعدی
- **تنظیم لینک مستقیم مینی‌اپ در `docs/telegram.js` (خط ۹):**
  متغیر `MINI_APP_DIRECT_URL` فعلاً خالی (`''`) است. به محض قطعی شدن لینک BotFather به شکل `https://t.me/YOUR_BOT/YOUR_APP` باید اینجا ست شود تا لینک‌های دعوت مستقیماً داخل مینی‌اپ تلگرام با `?startapp=CODE` باز شوند.
- تست نهایی لایوت فول‌اسکرین/لنداسکیپ ۱۶:۹ و چت صوتی روی تلگرام واقعی (اندروید و iOS) و رفع هر باگ احتمالی.

## ۵. شروع کار روی سیستم جدید
```bash
git clone https://github.com/alireza4064/gol-ya-pooch-online.git
cd gol-ya-pooch-online
```
برای تست محلی فایل‌های `docs/` کافی است یک سرور استاتیک ساده (مثل `npx serve docs`) اجرا کنید یا پس از `git push` مستقیماً روی لینک GitHub Pages / تلگرام تست بگیرید.
