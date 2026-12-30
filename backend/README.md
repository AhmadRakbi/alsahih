# Backend

هذا المجلد يحتوي خدمة `NestJS` الأساسية مع Prisma وقاعدة البيانات.

## التحقق السريع

من داخل `backend`:

```powershell
npm run test:smoke
```

هذا الأمر يشغّل:
- `src/auth/auth.controller.spec.ts`
- `src/reports/reports.controller.spec.ts`

وهو مناسب لتثبيت عقود:
- `login / refresh / logout / me / sessions`
- `dashboard-summary / quantity-alerts / balances`

## التحقق الكامل الحالي

من داخل `backend`:

```powershell
npm run test:verify
```

هذا يشغّل:
1. `test:smoke`
2. `test:e2e:auth`

## التحقق الكامل الآمن على قاعدة البرنامج الحالية

من داخل `backend`:

```powershell
npm run test:verify:safe
```

هذا يشغّل:
1. `test:smoke`
2. `test:e2e:auth:safe`

هذا المسار:
- لا يعمل `truncate`
- لا يحتاج `E2E_DATABASE_URL`
- ينشئ `user` مؤقت فقط
- يفحص `login / me / sessions / refresh / logout`
- ثم ينظف وراءه

## e2e auth flow

الأمر:

```powershell
npm run test:e2e:auth
```

هذا الاختبار **لن يعمل إلا إذا** كانت المتغيرات التالية موجودة:

```powershell
$env:RUN_DB_E2E="true"
$env:E2E_DATABASE_URL="mysql://USER:PASSWORD@HOST:3306/DB_NAME"
```

ثم:

```powershell
npm run test:e2e:auth
```

## ماذا يغطي e2e auth

الاختبار الموجود في [auth-flow-db.e2e-spec.ts](/C:/Users/ARAXS/Desktop/محاسبة%20مستودع/backend/test/auth-flow-db.e2e-spec.ts:1) يغطي:
- `POST /auth/login`
- `GET /auth/me`
- `GET /auth/sessions`
- `POST /auth/refresh`
- `POST /auth/logout` للجهاز الحالي
- `POST /auth/logout` لكل الأجهزة
- التحقق أن `refresh` يفشل بعد إلغاء الجلسة

## e2e auth safe

الأمر:

```powershell
npm run test:e2e:auth:safe
```

الملف:

- [auth-flow-safe.e2e-spec.ts](/C:/Users/ARAXS/Desktop/محاسبة%20مستودع/backend/test/auth-flow-safe.e2e-spec.ts:1)

هذا الاختبار يعمل على قاعدة البرنامج الحالية لكن بشكل آمن:
- ينشئ مستخدم اختبار مؤقت
- يربطه مع `ADMIN`
- ينفذ flow الجلسات كاملًا
- يحذف بياناته بعد النهاية

## ملاحظة مهمة

اختبارات `DB E2E` تستخدم قاعدة بيانات **اختبار معزولة** وتقوم بعمل:
- `prisma db push --accept-data-loss`
- تنظيف للجداول
- seed خاص بالاختبار

لذلك لا يجب توجيه `E2E_DATABASE_URL` إلى قاعدة بيانات المستخدم الفعلية.
