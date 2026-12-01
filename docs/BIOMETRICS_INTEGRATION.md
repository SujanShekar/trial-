# Vidog Biometrics Integration

The portal treats the Vidog Python/FastAPI model service as a private loopback service (`127.0.0.1:8000`). The browser never calls the Python service directly; all requests flow `Frontend -> Express -> Python`.

## Environment Variables

Configure these in `.env` (see `.env.example`):

- `BIOMETRIC_ENABLED`: `true` to enable synchronous biometric enrollment and identification; `false` disables all Python calls and hides/ignores video enrollment.
- `BIOMETRIC_SERVICE_URL`: Private URL of the Python service (default `http://127.0.0.1:8000`). Never expose this to the frontend.
- `BIOMETRIC_REGISTER_TIMEOUT_MS`: Timeout for synchronous `POST /api/v1/register` (default `120000` ms).
- `BIOMETRIC_IDENTIFY_TIMEOUT_MS`: Timeout for `POST /api/v1/identify` (default `60000` ms).
- `ADMIN_DELETE_TOKEN`: Secret shared between `scripts/delete-case.ts` and Python `DELETE /api/v1/case/{case_id}` via the `X-Admin-Token` header.

## Synchronous Enrollment & Edit Flow

- Applies **only when `animalType === 'Dog'`**. Non-dog cases reject `nose_video` / `body_video` with `400` and save as text-only cases.
- Staff can upload optional `nose_video` and/or `body_video` in `POST /api/cases` and `PATCH /api/cases/:id` (`multipart/form-data`). Videos are buffered in memory by `multer` and streamed directly to Python—never written to disk by the portal.
- On create, Express generates the case UUID up front (`crypto.randomUUID()`) so the same `case_id` is used in both PostgreSQL and Python.
- Express awaits `POST /api/v1/register`. Python processes all requested streams in memory and writes `nose_vectors.npz` / `body_vectors.npz` / `meta.json` atomically **only if all requested streams succeed**. On any failure (`422`), nothing is saved in Python or PostgreSQL.
- **Stream locking & re-upload rule**: Once a stream's vector flag (`hasNoseVector` / `hasBodyVector`) is `true`, that stream is locked (`409 vectors already stored`) unless **both** streams are enrolled and **both** used the 10-frame blurry fallback (`nose_blurry_fallback_used && body_blurry_fallback_used`), in which case `reuploadAllowed` is `true` and either or both streams can be re-uploaded.

## Identification Flow (History Page)

- Staff upload one JPEG/PNG photo and select a modality toggle (`Nose` or `Body`).
- Express forwards `image` + `modality` to Python `POST /api/v1/identify`.
- `Nose` mode requires a YOLO snout detection (`422 no nose detected` otherwise) and matches against nose/face embeddings; `Body` mode matches against body embeddings.
- Statuses returned to the UI:
  - `MATCH`: Displays the matched dog case record.
  - `LOW_CONFIDENCE`: Displays up to 3 dog candidates (`UNKNOWN` dropped) with a visual verification banner.
  - `UNKNOWN`: Displays "No matching dog found" with a "Register as new case" button.

## Developer-Only Case Deletion

Cases cannot be deleted from the website (`DELETE /api/cases/:id` is removed). To remove a case as a developer on the server:

```bash
npx tsx scripts/delete-case.ts <case-id-or-case-number> [--yes]
```

This prints the case and clinical entry count, prompts for confirmation (unless `--yes` is passed), deletes the case and its clinical entries in a PostgreSQL transaction, and then calls Python `DELETE /api/v1/case/{case_id}` with `X-Admin-Token`.

## Security & Deployment Checklist

- **Do not make the Python service publicly reachable.** Bind uvicorn to `127.0.0.1` only (`uvicorn api:app --host 127.0.0.1 --port 8000`) and firewall port `8000`.
- Set a strong random `ADMIN_DELETE_TOKEN` in both the portal `.env` and the Python service environment.
- Back up `vidog_pure_cosine_similarity/data/gallery_v2/`; it is the only vector store.
