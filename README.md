# Freshy — متجر خضروات وفواكه طازجة

Preview deployment trigger. متجر عربي RTL متجاوب على Cloudflare Pages + Workers + D1.

متجر عربي RTL متجاوب على Cloudflare Workers + Static Assets + D1. يشمل واجهة تسوق، بحث وتصنيفات وسلة، تسجيل طلبات، إرسال ملخص الطلب عبر WhatsApp، ولوحة إدارة.

## البنية
- src/worker.js: API ومنطق الخادم.
- public/index.html: واجهة المتجر.
- public/admin/index.html: لوحة الإدارة.
- public/css و public/js: ملفات الواجهة.
- migrations: مخطط D1.
- seed: بيانات تجريبية اختيارية.

## تجهيز Cloudflare
1. أنشئ D1 باسم freshy-db.
2. ضع database_id في wrangler.toml بدل REPLACE_WITH_FRESHY_D1_DATABASE_ID.
3. نفّذ npm install.
4. أضف الأسرار: ADMIN_USERNAME و ADMIN_PASSWORD و SESSION_SECRET باستخدام wrangler secret put. لا ترفعها إلى GitHub.
5. نفّذ npm run db:migrate:remote.
6. اختبر npm run dev ثم انشر npm run deploy.

البيانات التجريبية اختيارية: npm run db:sample:remote. لا تشغلها على قاعدة الإنتاج إلا إذا أردت المنتجات التجريبية. أضف رقم واتساب والهاتف والعنوان ورسوم التوصيل والمنتجات الحقيقية من لوحة الإدارة. الطلبات تسجل في D1 ثم يفتح WhatsApp؛ لا توجد بوابة دفع إلكتروني حالياً.

Preview trigger 2.
