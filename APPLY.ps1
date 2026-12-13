# من مجلد المشروع، بعد فك الـ zip فوقه:
Remove-Item -Force src\features\takeoff\drawing-form.tsx, src\features\takeoff\drawings-panel.tsx -ErrorAction SilentlyContinue
npx prisma generate
npx prisma validate
npx tsc --noEmit
npm test
