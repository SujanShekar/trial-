# People for Animals (PFA) Portal

A comprehensive portal for managing animal rescues, clinical cases, wildlife, inventory, and donations for People for Animals (PFA).

## Features

- **Rescue Management**: Track cases from field reporting to clinical recovery, using a `field_reports` staging table for Driver submissions before atomic Doctor case registration.
- **Driver Field Intake & Kannada Support**: Mobile-first rescue reporting screen (`/field-report`) for ambulance drivers with an `English | ಕನ್ನಡ` toggle (`react-i18next` + locally bundled `@fontsource/noto-sans-kannada`).
- **Dog Biometric Identification**: Synchronous nose & body video enrollment during dog intake/edit and photo-based dog matching (`Nose` / `Body`) via the local FastAPI biometric engine.
- **QR Code Strips & Public Lookup**: Automatic generation of 2cm × 28cm URL-encoded QR strips (`qr_generator.py`), a Dashboard **QR** directory (`/qr`) with download/print, and a sanitized public read-only endpoint (`GET /api/public/cases/:caseNumber`).
- **Wildlife Portal**: Specialized tracking for avian and exotic rescues.
- **Inventory & Medical**: Real-time stock tracking for medicines and housekeeping supplies.
- **ABC (Animal Birth Control)**: Manage sterilization programs and records.
- **Donation Tracking**: Secure logging of financial support.
- **Reports & Analytics**: Dashboard for census and trends.
- **Secure Auth**: Role-based access control for Admins, Doctors, Data Entry, and Drivers (deny-by-default).

## Tech Stack

- **Frontend**: React 19, Vite, Tailwind CSS, `react-i18next`, `@fontsource/noto-sans-kannada`, Lucide Icons.
- **Backend**: Node.js (Express), Prisma ORM, PostgreSQL.
- **Biometrics & QR Service**: Python (FastAPI, Uvicorn), PyTorch (`DNNetV3`), OpenCV, ONNX Runtime (`nose_detector.onnx`), `qrcode`, Pillow.
- **Testing**: Jest, Supertest, React Testing Library.

## Getting Started

### Prerequisites

- Node.js (v18+)
- PostgreSQL database
- Python 3.11+ (for the local dog biometrics service in `vidog_pure_cosine_similarity/`)

### Database Setup

For a fresh local database, run:

```bash
npx prisma migrate deploy
npx prisma generate
# Optional sample data
npx prisma db seed
```

For an existing database with cases, first apply migrations through
`20261011000000`, run `npm run backfill:case-numbers`, then deploy the remaining
migrations and regenerate Prisma.

1. **Install PostgreSQL**:
   - Download and install PostgreSQL from the official website: [https://www.postgresql.org/download/](https://www.postgresql.org/download/)
   - During installation, set a password for the default `postgres` user (remember this password).
   - The default port is `5432`.

2. **Create a Database**:
   - Open pgAdmin (installed with PostgreSQL) or use the command line tool `psql`.
   - Connect to your PostgreSQL server using the `postgres` user.
   - Create a new database named `pfa_db` (or any name you prefer):
     ```sql
     CREATE DATABASE pfa_db;
     ```

3. **Configure DATABASE_URL**:
   - The `DATABASE_URL` follows the format: `postgresql://username:password@host:port/database?schema=public`
   - For a local PostgreSQL installation with default settings:
     - Username: `postgres`
     - Password: The password you set during installation
     - Host: `localhost`
     - Port: `5432`
     - Database: `pfa_db`
     - Example: `postgresql://postgres:mypassword@localhost:5432/pfa_db?schema=public`
   - Copy `.env.example` to `.env` and update the `DATABASE_URL` with your connection string.

### Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   ```
3. Set up environment variables:
   ```bash
   cp .env.example .env
   # Add your DATABASE_URL
   ```
4. Initialize the database:
   ```bash
   npx prisma migrate deploy
   npx prisma generate
   npx prisma db seed
   ```

### Development

1. **Start the Python Biometrics Service** (in Terminal 1, from `vidog_pure_cosine_similarity/`):

```powershell
cd vidog_pure_cosine_similarity
pip install -r requirements.txt
$env:ADMIN_DELETE_TOKEN="local-dev-secret-123"
uvicorn api:app --host 127.0.0.1 --port 8000
```

> Uses `.env` settings `BIOMETRIC_ENABLED=true`, `BIOMETRIC_SERVICE_URL=http://127.0.0.1:8000`, and matching `ADMIN_DELETE_TOKEN`.

2. **Start the Portal** (in Terminal 2, from the project root):

```bash
npm run dev
```

The app will be available at `http://localhost:8082`.

## Testing

The project uses a dual-project Jest configuration for both backend and frontend tests.

### Running All Tests

```bash
npm test
```

### Backend Tests (Server)

Located in `server/tests/`. Built with `supertest` and mocked Prisma.

```bash
# Run only server tests
npx jest --selectProjects server
```

### Frontend Tests (Client)

Located in `src/` (e.g., `App.test.tsx`). Built with React Testing Library and JSDOM.

```bash
# Run only client tests
npx jest --selectProjects client
```

## Project Structure

- `server/`: Express backend modules and API routes (including `routes/fieldReport.routes.ts`, `routes/publicCase.routes.ts`, and `services/qr.ts`).
- `src/`: React frontend source code (`locales/en.json`, `locales/kn.json`, `pages/DriverFieldReportPage.tsx`, `pages/DriverReportsPage.tsx`, `pages/QrCodesPage.tsx`, etc.).
- `prisma/`: Database schema and migrations.
- `vidog_pure_cosine_similarity/`: Local Python FastAPI biometric & QR service (`api.py`, `qr_generator.py`, `checkpoints/`, `data/gallery_v2/`).
- `scripts/`: Maintenance & admin CLI utilities (including `delete-case.ts`).
- `docs/`: Technical documentation ([Biometrics Integration](docs/BIOMETRICS_INTEGRATION.md), [Biometrics Technical Walkthrough](docs/BIOMETRICS_TECHNICAL_WALKTHROUGH.md)).
- `metadata.json`: Application metadata and permissions.

## Security

- **Data Sanitization**: Core utility used to strip relational/immutable fields before DB writes, and strict allowlisting on `GET /api/public/cases/:caseNumber` to strip reporter PII.
- **Mocking**: All tests use mocked database and APIs to ensure isolation.
- **RBAC & Auth**: UI and API routes are restricted based on user roles (`Admin`, `Doctor`, `Data Entry`, and `Driver`, where `Driver` is strictly limited to `POST /api/field-reports` and own profile/password updates). `POST /api/auth/register` requires an Admin token, and `requireAuth` verifies live `isActive` and `role` in PostgreSQL on every request.
