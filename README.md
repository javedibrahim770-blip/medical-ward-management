# Medical Ward Management System - Teaching Hospital Kech
A full-stack web application built to digitize paper-based medical ward treatment charts, patient admissions, medication administration records (MAR), and clinical shift handovers.
## Live Links
- Frontend (Cloudflare Pages): https://kech-ward-frontend.pages.dev
- Backend API (Cloudflare Workers): https://kech-ward-backend.javedibrahim770.workers.dev
## Tech Stack
- Frontend: React, Vite, Tailwind CSS
- Backend: Hono on Cloudflare Workers
- Database: MongoDB Atlas (2 collections: users and patients with embedded treatment charts)
- Authentication: JWT + Role-Based Access Control (Admin and Staff)
- AI Integration: Cloudflare Workers AI (Clinical Shift Handover Summary)
## Key Features
- Role-Based Access: Staff self-registration with Admin approval workflow.
- Patient Management: Admission, ward/bed tracking, discharge, and archive workflows.
- Digital Treatment Chart (MAR): Date-wise AM/PM medication administration tracking and medicine modification history.
- Smart Handover Assistant: AI-generated clinical handover summaries for shift transitions.
## Environment Variables
See .env.example for the required configuration variables.
## Local Setup
1. Backend: cd backend -> npm install -> npm run dev
2. Frontend: cd frontend -> npm install -> npm run dev
## Screenshots
### Login Screen
![Login Screen](screenshots/1-login.png)
### Ward Dashboard & Treatment Chart
![Ward Dashboard & Treatment Chart](screenshots/2-dashboard.png)
### Smart Handover AI Assistant
![Smart Handover AI Assistant](screenshots/3-ai-assistant.png)
