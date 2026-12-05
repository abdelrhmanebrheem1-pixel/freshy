# فريشي Freshy — متجر خضروات وفواكه (Cloudflare Workers + D1)

متجر كامل: واجهة عملاء + لوحة تحكم عربية RTL + API آمن على Cloudflare Workers + قاعدة بيانات D1 فقط.
الطلبات تُسجَّل في D1 ثم تُفتح رسالة واتساب منظمة جاهزة للإرسال لرقم المتجر.

## الهيكل
```
src/worker.js            ← الـ API (Workers)
migrations/0001_init.sql ← الجداول + الإعدادات الافتراضية
seed/sample_products.sql ← بيانات تجريبية اختيارية (بدون صور)
public/                  ← الواجهة (index.html) ولوحة التحكم (/admin)
wrangler.toml            ← إعدادات النشر وربط D1
```

## 1) التجهيز
```bash
npm install
npx wrangler login
```

## 2) إنشاء قاعدة D1 وربطها
```bash
npx wrangler d1 create freshy-db
```
انسخ `database_id` الظاهر وضعه في `wrangler.toml` مكان `ضع-database_id-هنا`.

## 3) إنشاء الجداول
```bash
npm run db:migrate:remote      # على Cloudflare
npm run db:migrate:local       # للتجربة المحلية
# اختياري: منتجات تجريبية لمعاينة الشكل (احذفها لاحقاً من اللوحة)
npm run db:sample:remote
```

## 4) بيانات دخول المدير (Secrets — لا تُكتب في الملفات)
```bash
npx wrangler secret put ADMIN_USERNAME
npx wrangler secret put ADMIN_PASSWORD     # كلمة مرور قوية
npx wrangler secret put SESSION_SECRET     # نص عشوائي طويل (32+ حرفاً)
```
توليد نص عشوائي: `openssl rand -base64 48`

## 5) النشر
```bash
npm run deploy
```
لوحة التحكم: `https://اسم-موقعك/admin`

## النشر من GitHub
1. ارفع المشروع على GitHub (الملف `.gitignore` يمنع رفع الأسرار).
2. Cloudflare Dashboard ← Workers & Pages ← Create ← Import a repository.
3. Build command: (فارغ)  — Deploy command: `npx wrangler deploy`.
4. أضف الـ Secrets الثلاثة من Settings ← Variables and Secrets، وتأكد من ربط D1 بالاسم `DB` (موجود في wrangler.toml).

## التجربة محلياً
```bash
cp .dev.vars.example .dev.vars   # عدّل القيم
npm run db:migrate:local
npm run dev
```

## أول خطوات بعد الدخول
1. **الإعدادات**: ارفع صورة الـ Hero، وضع **رقم واتساب** المتجر ورسوم التوصيل.
2. **الأقسام**: عدّل/أضف الأقسام وارفع صورة لكل قسم.
3. **المنتجات**: أضف المنتجات وصورها وأسعارها ووحدات البيع.
4. **العروض**: اختر منتجاً وحدد نسبة الخصم (وتاريخ الانتهاء اختيارياً).

## ملاحظات
- الصور تُضغط في المتصفح وتُخزَّن داخل D1 وتُخدم من `/api/img/:id` مع كاش طويل.
- الأسعار والإجمالي يُحسبان **على الخادم** من قاعدة البيانات، فلا يمكن التلاعب بها من المتصفح.
- حماية الدخول: كوكي HttpOnly + Secure + SameSite=Strict، وحد لمحاولات الدخول الفاشلة، وفحص Origin للطلبات.
- للـ SEO غيّر `YOUR-DOMAIN.com` في `public/robots.txt` و`public/sitemap.xml`.
- وحدة "كيلو" تزيد بمقدار نصف كيلو؛ باقي الوحدات بمقدار 1.
