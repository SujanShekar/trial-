# PFA Dog Biometrics — Complete Technical & Code Walkthrough

This document explains **every part of the biometric video & photo integration** in plain, technical detail: how the system is architected, how each workflow executes line-by-line across files, and **what was changed in every file and why**.

---

## 1. Big-Picture Architecture

The system has **three separate layers** that work together:

```
┌────────────────────────┐       HTTP (JSON / Multipart)       ┌──────────────────────────┐
│  React Frontend (UI)   │ ──────────────────────────────────▶ │  Express Backend (Node)  │
│  Port 3000 (Vite)      │ ◀────────────────────────────────── │  Port 5000 / 3000        │
└────────────────────────┘                                     └────────────┬─────────────┘
                                                                            │
                                                      Server-to-Server HTTP │
                                                      (127.0.0.1:8000)      │
                                                                            ▼
┌────────────────────────┐                                     ┌──────────────────────────┐
│  PostgreSQL Database   │ ◀────── Prisma ORM (Express) ────── │  Python FastAPI Service  │
│  (cases, metadata)     │                                     │  (Vidog AI Engine)       │
└────────────────────────┘                                     └────────────┬─────────────┘
                                                                            │ Writes .npz + meta.json
                                                                            ▼
                                                               ┌──────────────────────────┐
                                                               │  data/gallery_v2/<UUID>/ │
                                                               └──────────────────────────┘
```

### Core Architectural Decisions (Why it was built this way)

1. **Browser never talks to Python directly:**
   All biometric requests go `Frontend → Express → Python`. The Python URL (`BIOMETRIC_SERVICE_URL=http://127.0.0.1:8000`) and delete secret (`ADMIN_DELETE_TOKEN`) live only in server-side `.env` variables, never in frontend JavaScript.
2. **Synchronous enrollment (no background queue):**
   Previously, a background queue (`biometricQueue.ts`) saved cases first and retried videos later. That was removed so registration is **atomic**: when a user submits a dog case with videos, Express waits for Python to extract and save the vectors *before* writing the case to PostgreSQL. If video processing fails (e.g., no dog nose detected), **nothing is written** to PostgreSQL or Python's gallery folder, and the user gets immediate per-stream feedback (`422`).
3. **Upfront UUID shared between PostgreSQL and Python:**
   Express generates `crypto.randomUUID()` *before* calling Python so the exact same UUID becomes both the `cases.id` primary key in PostgreSQL and the folder name `data/gallery_v2/<UUID>/` in Python.
4. **Dog-only enforcement:**
   Biometrics only apply to dogs. Both the frontend (hides video boxes and clears state when switching away from `Dog`) and Express (`400 Bad Request` if videos are uploaded for non-dogs) enforce this.
5. **Stream locking + blurry-fallback exception:**
   Once a `nose` or `body` vector stream is stored, that stream is locked against accidental overwriting (`409 Conflict`). The only exception is when **both** streams are enrolled using blurry-frame fallback (`reuploadAllowed = true`), allowing the user to replace them with clearer footage.
6. **No web delete for cases:**
   `DELETE /api/cases/:id` was removed from Express so doctors/staff cannot accidentally erase biometric records through the UI. Deletion is restricted to a developer CLI script (`scripts/delete-case.ts`) protected by `ADMIN_DELETE_TOKEN`.

---

## 2. How the AI Model (`vidog_pure_cosine_similarity`) Works

Inside `vidog_pure_cosine_similarity/api.py`, four ML components are warmed up **once** at server startup:

| Component | File / Weight | Purpose |
| :--- | :--- | :--- |
| **`CLAHEPipeline(image_size=224)`** | `det5.py` | Normalizes lighting/contrast (CLAHE) and resizes frames to `224×224`. |
| **`DNNetV3(pretrained=True, use_head=True)`** | `checkpoints/teacher_best.pth` (or `dnnet_v3_best.pth`) | Deep neural network backbone producing **1024-dimensional** embedding vectors. Locked at startup so vector dimensions never mismatch across sessions. |
| **`NoseDetector`** | `checkpoints/nose_detector.onnx` | YOLO-based snout detector that locates and crops the dog's nose (`confidence >= 0.40`). |
| **`VideoRegistrationEngine`** | `video_engine.py` | Samples video frames (`target_fps=4.0`, `target_k_frames=45`), filters sharpness (`min_sharpness=65.0` for nose, `min_body_sharpness=35.0` for body), and falls back to best available blurry frames if needed (recording `blurry_fallback_used`). |
| **`PureCosineMatcher`** | `matcher.py` | Compares query embeddings against `data/gallery_v2/*/*.npz` using cosine similarity:<br>• `open_set_threshold=0.68`<br>• `match_acceptance_threshold=0.78`<br>• `body_acceptance_threshold=0.82`<br>• `nose_weight=0.80`, `body_weight=0.20` |

### What Python Saves on Disk
For each enrolled dog case, Python creates `vidog_pure_cosine_similarity/data/gallery_v2/<case_id>/` containing:
- `nose_vectors.npz` — `nose_vectors` and `face_vectors` NumPy arrays (`float32`), saved atomically via temp file + `os.replace`.
- `body_vectors.npz` — `body_vectors` NumPy array (`float32`), if a body video was provided.
- `meta.json` — enrollment summary protected by `FILE_WRITE_LOCK` (`threading.Lock()`):
  ```json
  {
    "case_id": "28006636-5899-4bed-be55-772945436a3c",
    "created_at": "2026-11-29 16:05:04",
    "updated_at": "2026-11-29 16:05:04",
    "nose_frames_enrolled": 11,
    "body_frames_enrolled": 0,
    "has_nose_stream": true,
    "has_body_stream": false,
    "nose_blurry_fallback_used": false,
    "body_blurry_fallback_used": false,
    "nose_reupload_recommended": false,
    "body_reupload_recommended": false
  }
  ```

---

## 3. End-to-End Workflows (Code Flow)

### Workflow A: Registering a New Dog Case (`POST /api/cases`)

1. **UI (`src/pages/NewCasePage.tsx`):**
   - Renders **Nose video** and **Body video** upload boxes **only** when `formData.animalType === 'Dog'`.
   - Changing `animalType` away from `'Dog'` clears `selectedNoseVideo`, `selectedBodyVideo`, and `videoErrors`.
   - On clicking **Save Case**, `handleFinalize` uploads the identification photo (`/api/upload`) and calls `addCase(newCase, { noseVideo, bodyVideo, animalType, onError })`.
2. **Frontend Context (`src/context/AppContext.tsx`):**
   - If `noseVideo` or `bodyVideo` is present, `addCase()` builds a `FormData` payload (attaching `nose_video` and/or `body_video` plus all text fields) instead of JSON, and sends `POST /api/cases` via `apiFetch`.
3. **Express Middleware & Route (`server/routes/case.routes.ts`):**
   - `parseOptionalCaseVideos` uses `multer.memoryStorage()` (300 MB max per file, `video/*` MIME filter) only when `Content-Type` is `multipart/form-data`.
   - `stripBiometricFields(sanitizeData(req.body))` prevents clients from spoofing `hasNoseVector`, `biometricStatus`, or legacy `videoUrl` fields.
   - Checks duplicate `caseNumber` (`409`).
   - Checks `isDogAnimalType(req.body)`: if videos were sent for a non-dog, returns `400`.
   - Generates `const caseId = crypto.randomUUID()`.
4. **Express Biometrics Client (`server/services/biometrics.ts`):**
   - `registerDog(caseId, streams)` wraps video `Buffer`s into `Blob`s inside a `FormData` object and sends `POST http://127.0.0.1:8000/api/v1/register` with `BIOMETRIC_REGISTER_TIMEOUT_MS` (default `120000` ms).
5. **Python Endpoint (`vidog_pure_cosine_similarity/api.py` → `POST /api/v1/register`):**
   - Validates `case_id` against `^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$` and `_safe_case_dir()` (prevents path traversal).
   - Streams uploaded videos to temp files (`MAX_VIDEO_BYTES = 150 MB`).
   - Processes nose video and/or body video **in memory first**.
   - **Atomic guarantee:** If *any* requested stream has an error (e.g., `"Could not extract any sharp nose frames..."`), it returns `422` JSON `{ detail: "...", errors: { nose: "...", body: "..." } }` and **writes nothing to disk**.
   - Only if all requested streams succeed does it write `.npz` files and `meta.json` atomically, returning `200 OK` with `{ status: "success", case_id, metadata }`.
6. **Database Commit (`server/routes/case.routes.ts`):**
   - Express verifies `meta.has_nose_stream` / `meta.has_body_stream` match what was uploaded.
   - Calls `prisma.case.create()` with `id: caseId`, `hasNoseVector`, `hasBodyVector`, `biometricStatus: 'enrolled'`, `biometricMetadata: reg.data`, and `biometricUpdatedAt`.
   - Returns `201 Created` with `enrichCase(newCase)` (which adds the computed `reuploadAllowed` boolean).

---

### Workflow B: Editing a Case & Stream Locking (`PATCH /api/cases/:id`)

1. **UI (`src/pages/EditCasePage.tsx`):**
   - Reads `caseItem.hasNoseVector`, `caseItem.hasBodyVector`, and `caseItem.reuploadAllowed`.
   - If a stream is already enrolled and `!reuploadAllowed`, that stream shows an **`Enrolled`** badge and its upload input is locked.
   - If `reuploadAllowed` is `true`, an amber banner informs the user that both streams were enrolled with blurry fallback frames and can be re-uploaded.
2. **Express (`server/routes/case.routes.ts` → `PATCH /:id`):**
   - Loads `existingCase` (`404` if missing).
   - Rejects non-dog video uploads (`400`).
   - Checks stream locks:
     - `reuploadAllowed = computeReuploadAllowed(existingCase)` (true only if `hasNoseVector && hasBodyVector && meta.nose_blurry_fallback_used === true && meta.body_blurry_fallback_used === true`).
     - If `!reuploadAllowed` and the user tries to upload `nose_video` when `existingCase.hasNoseVector` is already `true` (or same for `body_video`), Express returns `409 Conflict` (`"Nose vectors are already stored for this case"`).
   - Otherwise calls `registerDog(existingCase.id, ...)` to add/update the vectors on Python and updates PostgreSQL.

---

### Workflow C: Identifying a Dog from a Photo (`POST /api/biometrics/identify`)

1. **UI (`src/pages/HistoryPage.tsx` & `src/lib/biometrics.ts`):**
   - User selects **`Nose`** or **`Body`** modality toggle and uploads one JPEG/PNG photo (`<= 10 MB`).
   - `identifyDog(file, modality)` sends `POST /api/biometrics/identify` with `FormData(image, modality)`.
2. **Express (`server/routes/biometrics.routes.ts`):**
   - Requires role `Admin`, `Doctor`, or `Data Entry`.
   - Validates JPEG/PNG MIME (`<= 10 MB`) and `modality === 'nose' | 'body'`.
   - Calls `identifyDog(buffer, mime, modality)` in `server/services/biometrics.ts` → `POST http://127.0.0.1:8000/api/v1/identify` (default timeout `60000` ms).
3. **Python (`vidog_pure_cosine_similarity/api.py` → `POST /api/v1/identify`):**
   - In **`nose`** mode: runs `nose_detector.detect_and_crop(pil_img)`. Requires an actual YOLO detection (`source == "model"` and `confidence >= 0.40`); otherwise returns `422 "no nose detected"`. Extracts `emb_nose` & `emb_face`.
   - In **`body`** mode: extracts `emb_body` from the full image.
   - Runs `matcher.match(...)` (pure cosine similarity against the selected modality's vectors in `data/gallery_v2/`).
   - Returns `MATCH`, `LOW_CONFIDENCE`, or `UNKNOWN`, along with `top_match` and top 5 `candidates`.
4. **Express Post-Filtering (`server/routes/biometrics.routes.ts`):**
   - Queries PostgreSQL for all matched `case_id`s (`include: { clinicalEntries: true, reporter: true }`).
   - Filters via `isDogCase()` (drops any non-dog records) and drops `UNKNOWN` candidates, keeping up to **3** candidates for `LOW_CONFIDENCE`.
   - Returns:
     - `MATCH` → green card with score `%` and **Open case** link
     - `LOW_CONFIDENCE` → `"Possible match - verify visually"` with up to 3 candidate cards
     - `UNKNOWN` → `"No matching dog found"` + **Register as new case** button

---

### Workflow D: Developer-Only Case Deletion (`scripts/delete-case.ts`)

1. Run from `trial-`: `npx tsx scripts/delete-case.ts <case-id-or-case-number> [--yes]`
2. Looks up the case in PostgreSQL by `id` or `caseNumber`, prints its ID, case number, clinical entry count, and vector flags, and asks for `"yes"` confirmation (unless `--yes` is passed).
3. Deletes `clinicalEntries` and the `case` inside a `prisma.$transaction([...])`.
4. Calls `deleteDogBiometrics(record.id)` → sends `DELETE http://127.0.0.1:8000/api/v1/case/<UUID>` with header `X-Admin-Token: <ADMIN_DELETE_TOKEN>`.
5. Python validates the token using constant-time `hmac.compare_digest()` and removes `data/gallery_v2/<UUID>/` under `FILE_WRITE_LOCK` (idempotent if the folder was already absent).

---

## 4. File-by-File Change Summary

### Database & Environment

| File | What Changed | Why |
| :--- | :--- | :--- |
| `trial-/prisma/schema.prisma` | Added `hasNoseVector Boolean @default(false) @map("has_nose_vector")` and `hasBodyVector Boolean @default(false) @map("has_body_vector")` to `model Case`. | Fast, indexed boolean flags for stream locking and UI badges without parsing JSON blobs. Existing columns (`videoUrl`, `noseVideoUrl`, `bodyVideoUrl`, etc.) were preserved for non-destructive safety. |
| `trial-/prisma/migrations/20261127000000_add_case_vector_flags/migration.sql` | Additive `ALTER TABLE "cases" ADD COLUMN ...` + `UPDATE` backfill from `biometric_metadata`. | Adds the new columns safely in production without dropping data and backfills any pre-existing enrolled cases. |
| `trial-/server/db.ts` | Added `process.loadEnvFile()` before `PrismaClient` initialization. | Ensures `DATABASE_URL` is loaded from `.env` even when scripts run outside `package.json` `--env-file`. |
| `trial-/.env.example` & `.env` | Added `ADMIN_DELETE_TOKEN`, set `BIOMETRIC_REGISTER_TIMEOUT_MS=120000`, removed unused `BIOMETRIC_MAX_ATTEMPTS`. | Supports admin-only CLI deletion and gives synchronous video processing enough time (120s). |
| `trial-/package.json` | Removed `mock:biometrics` script; added `--env-file=.env` to `dev` and `start`. | Removes obsolete mock service and guarantees env vars load in dev/prod. |

### Python Biometric Service (`vidog_pure_cosine_similarity/`)

| File | What Changed | Why |
| :--- | :--- | :--- |
| `api.py` | • Rewrote `POST /api/v1/register` to process all streams in memory before writing anything.<br>• Added per-stream `errors` dict on `422`.<br>• Added `nose_blurry_fallback_used` and `body_blurry_fallback_used` booleans to `meta.json`.<br>• Updated `POST /api/v1/identify` to require `modality` (`"nose"` or `"body"`) and return `422 "no nose detected"` if YOLO misses a snout in nose mode.<br>• Added `DELETE /api/v1/case/{case_id}` gated by `X-Admin-Token` (`hmac.compare_digest`). | Guarantees atomic disk writes, modality-isolated identification, blurry-fallback tracking for re-uploads, and secure CLI-only deletion. |

### Express Backend (`trial-/server/`)

| File | What Changed | Why |
| :--- | :--- | :--- |
| `services/biometrics.ts` | Rewrote `registerDog()` to accept `VideoStreamInput` (`Buffer`) and stream via `Blob`; updated `identifyDog()` to pass `modality`; added `deleteDogBiometrics()`; typed `BiometricResult<T>` with `streamErrors`. | Enables direct memory-to-Python video streaming without saving raw videos to disk and surfaces per-stream errors. |
| `routes/case.routes.ts` | • Added `multer.memoryStorage()` (`parseOptionalCaseVideos`, 300 MB limit).<br>• Removed `DELETE /api/cases/:id` and `biometricQueue`.<br>• Updated `POST /` for upfront UUID + synchronous `registerDog` + dog-only `400`.<br>• Updated `PATCH /:id` for stream locking (`409`) and `computeReuploadAllowed()`.<br>• Added `enrichCase()` to attach `hasNoseVector`, `hasBodyVector`, `reuploadAllowed`. | Enforces atomic case creation, dog-only rules, stream locking, and removes web-based case deletion. |
| `routes/biometrics.routes.ts` | • Removed `/retry/:caseId` and `/re-enroll-all`.<br>• Kept `GET /status` (Admin-only).<br>• Updated `POST /identify` to require `modality`, filter out non-dog cases and `UNKNOWN` candidates, and pass through `MATCH` / `LOW_CONFIDENCE` (max 3) / `UNKNOWN`. | Aligns identification with modality selection and prevents non-dog or low-quality noise from reaching the UI. |
| `server.ts` | Removed `recoverBiometricQueue` import/startup call. | Queue system was retired in favor of synchronous enrollment. |
| *(Deleted)* `services/biometricQueue.ts` & `scripts/mock-biometric-service.ts` | Deleted files. | Replaced by synchronous Express → Python calls and real Python service. |

### React Frontend (`trial-/src/`)

| File | What Changed | Why |
| :--- | :--- | :--- |
| `types.ts` | Narrowed `Case.biometricStatus` to `'none' \| 'enrolled'`; added `hasNoseVector?`, `hasBodyVector?`, `reuploadAllowed?`, `biometricMetadata?`. | Matches the synchronous model where cases are either enrolled or not (no pending/failed queue states). |
| `lib/biometrics.ts` | Updated `identifyDog(file, modality)`; removed `retryBiometrics`; added `IdentifyStatus` and `IdentifyModality` types. | Passes the selected `nose` or `body` modality to Express. |
| `context/AppContext.tsx` | Extended `addCase()` and `updateCase()` with optional `CaseSubmitOptions` (`noseVideo`, `bodyVideo`, `animalType`, `onError`) to send `FormData` when videos are attached. | Allows `NewCasePage` and `EditCasePage` to submit multipart requests and receive structured `400`/`409`/`422` errors. |
| `pages/NewCasePage.tsx` | Replaced single Scene video with **Nose video** and **Body video** boxes (visible only for `Dog`); added `isProcessingVideos` spinner and per-stream error display. | Supports dual-stream dog enrollment and immediate feedback if Python rejects a video. |
| `pages/EditCasePage.tsx` | Added Dog-only biometric section with **`Enrolled`** badges, stream lock enforcement, amber re-upload banner when `reuploadAllowed`, and `isProcessingVideos` state; removed `retryBiometrics`. | Lets staff add a missing stream later (e.g., adding Body after Nose) while protecting already-enrolled streams. |
| `pages/CasesPage.tsx` | Simplified biometric badges to reflect `'none' \| 'enrolled'` and removed retry button/import. | Keeps case list aligned with the new synchronous status model. |
| `pages/HistoryPage.tsx` | Added **Identify a dog** card with `Nose`/`Body` toggle, `isIdentifying` spinner, `MATCH` card, `LOW_CONFIDENCE` candidate list, and `UNKNOWN` `"Register as new case"` CTA; removed legacy Gemini demo scanner. | Provides clean, production dog identification on the History tab. |
| `pages/AdminProfilesPage.tsx` | Simplified **Biometric service** status card to show `Service is online/unavailable` and `NONE` / `ENROLLED` counts. | Gives admins live visibility into Python health and database enrollment counts. |

### Scripts & Automated Tests

| File | Purpose |
| :--- | :--- |
| `trial-/scripts/delete-case.ts` | CLI tool to safely delete a case from PostgreSQL + Python gallery (`ADMIN_DELETE_TOKEN`). |
| `trial-/server/tests/biometrics-sync.test.ts` | 6 tests verifying dog-only `400`, atomic `422` failure (no DB write), shared UUID creation, `409` stream lock, blurry re-upload allowance, and `LOW_CONFIDENCE` filtering. |
| `trial-/server/tests/case-deletion-and-uploads.test.ts` | Verifies `DELETE /api/cases/:id` returns `404` even for Admins, while clinical entry deletion and `/api/uploads` still work. |
| `trial-/server/tests/api.test.ts` & `case-number.test.ts` | Updated assertions for upfront UUID creation, stripping legacy `videoUrl`, and `PATCH` `findUnique` lookup. |
