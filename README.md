# BIGGIES TECHMART — E-commerce starter build

Brand: **BIGGIES TECHMART**  
Company: **Biggies Technology Services Limited**  
Market: Nigeria-wide · Currency: Nigerian Naira (₦)

This build uses the uploaded BIGGIES TECHMART prototype as its baseline and the accompanying 21-page specification as the product brief.

## Included in this build

- Responsive customer storefront with product search, category filtering, cart and solar estimate panel.
- Node.js/Express REST API and PostgreSQL/Prisma schema.
- Database-backed product catalogue and order creation with stock checks.
- API login for staff, JWT authentication, password hashing, rate limiting, CORS allow-list and security headers.
- API-enforced staff roles: Super Admin, Order Manager, Inventory Manager, Customer Support and Report Manager.
- Admin dashboard connected to the API for product management, order review/status updates, staff accounts and CSV export.
- Expo / React Native mobile app starter connected to the same API base URL. Android and iOS builds require app signing, device testing and store configuration.
- Demonstration seed catalogue spanning the proposal's product departments.

## Important: implementation status

This is an expanded development foundation, not a completed production e-commerce system. It is not ready to accept live payments or real customer transactions. The proposal's complete scope still requires the items below.

### Remaining before public launch

1. Paystack and Flutterwave payment initiation, server-side verification and signed webhook handling; bank-transfer instructions and reconciliation.
2. Customer registration/login, password recovery, customer profile, saved addresses, wishlist and order history/tracking.
3. Configurable Nigeria-wide delivery zones, charges and delivery estimates.
4. Product variations, multiple image uploads/cloud storage, warranty fields, technical specifications and customer reviews.
5. Persistent solar/security quotation enquiries and a more complete sizing/quotation workflow.
6. Email/SMS/WhatsApp notifications and mobile push notifications.
7. Production-grade 2FA, session revocation, password reset, stronger audit coverage and security review.
8. Complete mobile app flows: onboarding, account, category navigation, product details, checkout, payments, orders, notifications and support.
9. Privacy policy, terms, delivery, returns/refunds and FAQ content approved by the business.
10. Automated encrypted backups, monitoring, restore tests, load testing and production deployment.

Sample product data and prices are illustrative. Confirm model, condition, specifications, warranty, price and stock before publishing. Never use the sample administrator credentials for a public deployment.

## Local setup

Requirements: Docker Desktop with Docker Compose, or Node.js 22+ and PostgreSQL 16+.

1. Copy `backend/.env.example` to `backend/.env`.
2. Set a unique random `JWT_SECRET` (at least 32 characters), `ADMIN_EMAIL`, and a strong `ADMIN_PASSWORD` (at least 12 characters).
3. Create a root `.env` file with a strong `POSTGRES_PASSWORD`.
4. Start database and API from the project root:

   ```bash
   docker compose up --build -d
   ```

5. Seed the owner account and demonstration products:

   ```bash
   docker compose exec api npm run db:seed
   ```

6. Start the storefront from the project root:

   ```bash
   python -m http.server 5500
   ```

7. Open `http://localhost:5500` and the admin at `http://localhost:5500/admin.html`.
8. Sign into the admin using the email/password configured in `backend/.env`.

API health check: `http://localhost:4000/api/health`.

## Mobile app starter

The Expo project is in `mobile/`. Replace the placeholder API URL in `mobile/App.js` and `mobile/app.json` with the deployed HTTPS API URL. Then install dependencies and run `npm install` followed by `npx expo start` inside `mobile/`. Do not use localhost on a physical device. Android and iOS release builds require platform credentials and store accounts.

## Architecture

- Storefront: HTML/CSS/JavaScript (starter implementation)
- Admin: HTML/CSS/JavaScript with authenticated API calls
- Mobile: React Native / Expo starter
- Backend: Node.js / Express REST API
- Database: PostgreSQL via Prisma
- Planned payments: Paystack and Flutterwave
- Planned notifications: Firebase Cloud Messaging and Apple Push Notification service

## Production checklist

- Register and configure the real domain and HTTPS.
- Deploy API and managed PostgreSQL; configure encrypted backups and test restoration.
- Configure production CORS, secrets and image storage.
- Implement and test payment webhooks before enabling payment options.
- Complete customer, delivery, notification, legal and mobile features listed above.
- Test every staff role and all checkout/order edge cases.
- Perform independent security and load testing.
- Prepare Google Play and Apple App Store metadata, signing and submission.
