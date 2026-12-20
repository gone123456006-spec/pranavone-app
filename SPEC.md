# PRANAV ONE — Product Specification (`SPEC.md`)

## Problem
Students preparing for Indian competitive and school exams lack a unified, distraction-free platform combining structured courses, live interactive classes, practice tests/DPPs, and secure progress tracking—while teachers and admins need one portal to manage content, batches, attendance, and payments.

## Target Users
- **Students**: School (Class 9–12) and competitive exam learners using Android/iOS mobile app.
- **Teachers**: Educators managing assigned batches, lessons, live classes, assignments, and tests.
- **Admins**: Platform operators managing users, courses, enrollments, payments, coupons, and audit logs.

## MVP Features (Max 5)
1. **Phone OTP Auth & Dynamic Onboarding**: Firebase phone OTP login, JWT session tokens, and dynamic student profile setup (education level, exam target, subjects, language).
2. **Course Hierarchy & Protected Media**: `Course > Subject > Chapter > Lesson` with Cloudflare R2 signed URLs for recorded videos and PDFs, plus progress/resume playback.
3. **Payments & Enrollment**: Razorpay server-side order creation, signature/webhook verification, and idempotent enrollment activation.
4. **Live Classrooms & Attendance**: LiveKit WebRTC rooms with host moderation, Socket.IO chat/raise-hand, and server-verified attendance.
5. **Tests, Question Bank & Assignments**: Server-timed MCQ tests (practice/DPP/mock), negative marking, explanations, and assignment submissions.

## "Not Now" List (Post-MVP)
- Offline encrypted video downloads & DRM
- Automated PDF certificates & leaderboards
- Google Sign-In & multi-language UI localization
- Referral/affiliate engine & complex promo rules

## Main Screens & User Flow
- **Mobile (`apps/mobile`)**: Splash -> Login (Phone/OTP) -> Onboarding Profile -> Tabs (`Home`, `Courses`, `Live`, `Tests`, `Profile`) -> Course Detail -> Video/PDF Player | Live Room | Test Runner -> Results.
- **Web Dashboard (`apps/admin`)**: Login -> Overview -> Students & Teachers -> Courses & Curriculum -> Live Classes -> Tests & Question Bank -> Payments & Coupons -> Settings & Audit Logs.
