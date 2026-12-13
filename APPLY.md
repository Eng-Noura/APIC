فك الـ zip فوق مجلد المشروع (يستبدل الملفات بنفس المسارات)، بعدها:

  npx prisma generate
  npx prisma validate
  npx tsc --noEmit
  npm test
  npx prisma migrate deploy        # أو migrate dev على الداتابيز المحلية
  npx tsx prisma/seed/backfill-shape-kind.ts   # لو فيه parts قديمة عليها DXF
