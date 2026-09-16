# GigArmour

GigArmour is a parametric income-insurance platform for gig workers. It uses Clerk authentication, Tomorrow.io weather triggers, a four-layer fraud assessment, and Razorpay UPI payouts.

## Architecture

- **Frontend:** React 19, Vite 8, Tailwind CSS 4
- **Backend:** Node.js, Express 5, Mongoose/MongoDB
- **Authentication:** Clerk
- **Weather:** Tomorrow.io
- **Payments:** Razorpay UPI
- **Claims:** Automatic disruption detection, four-layer fraud scoring, and explicit admin fund approval

No claim payout is released without an approved `fundApproval` record and a positive approved amount.

## Backend environment

Create `GigArmourBackend/.env` from `.env.example`:

- `MONGO_URI`
- `CLERK_PUBLISHABLE_KEY`
- `CLERK_SECRET_KEY`
- `TOMORROW_API_KEY`
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_ACCOUNT_NUMBER`
- `RAZORPAY_WEBHOOK_SECRET` (optional but recommended)
- `FRONTEND_URL`
- `NODE_ENV`
- `PORT`

## Frontend environment

Create `GigArmourFrontend/.env` from `.env.example`:

- `VITE_API_URL`
- `VITE_CLERK_PUBLISHABLE_KEY`

## Local development

```powershell
cd GigArmourBackend
npm install
npm start
```

```powershell
cd GigArmourFrontend
npm install
npm run dev
```

## Production

Deploy the backend to Render or Railway and the frontend to Vercel:

```powershell
cd GigArmourBackend
npm start
```

```powershell
cd GigArmourFrontend
npm run build
npm run preview
```
