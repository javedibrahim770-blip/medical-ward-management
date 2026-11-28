# Medical Ward Management System - Teaching Hospital Kech

A full-stack web application built to digitize paper-based medical ward treatment charts, patient admissions, medication administration records (MAR), and clinical shift handovers.

## Problem Statement

In many wards of Teaching Hospital Kech, treatment charts, patient admissions and shift handovers are kept on paper. Paper charts get lost or are hard to read, doctors and nurses cannot quickly see which medicine was given and when, and at shift change a lot of time is spent explaining each patient verbally.

## Who It Helps

- Nurses and doctors: record and check daily medicines (AM/PM) in one place.
- Ward admins: approve staff accounts, manage patients, beds and discharges.
- Patients: fewer missed or repeated doses because the record is clear.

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

## How the AI Feature Works

The Smart Handover Assistant is on the "AI assistant" page. When staff click the button, the frontend calls the backend AI route. The backend sends the patient and treatment information to Cloudflare Workers AI with a clear prompt, and the model returns a short clinical handover summary. The summary is shown on screen so the next shift can read it quickly. If the input is empty or the AI fails, the app shows a clear error message.

## Environment Variables

See .env.example for the required configuration variables.

## Local Setup

1. Backend: cd backend -> npm install -> npm run dev
2. Frontend: cd frontend -> npm install -> npm run dev

## Setting Up Secrets Locally

- Backend: copy backend/.env.example to backend/.dev.vars and fill in MONGODB_URI and JWT_SECRET.
- Frontend: copy frontend/.env.example to frontend/.env and set VITE_API_URL.

## Screenshots

### Login Screen
![Login Screen](screenshots/1-login.png)

### Ward Dashboard & Treatment Chart
![Ward Dashboard & Treatment Chart](screenshots/2-dashboard.png)

### Smart Handover AI Assistant
![Smart Handover AI Assistant](screenshots/3-ai-assistant.png)
