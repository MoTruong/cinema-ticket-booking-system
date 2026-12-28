# Kết quả GitHub Actions CI – Release Candidate (`a7aaf93`)

## 1. Thông tin Workflow & Run gần nhất trên `main`

- **Workflow:** `Pull Request CI` ([`.github/workflows/ci.yml`](../.github/workflows/ci.yml))
- **Nhánh / Commit SHA:** `main` · `a7aaf937792c9ec8be1d32a69c1d277a00175dd3` (`Merge pull request #81 from MoTruong/ci/full-e2e`)
- **Run ID:** [`52065718955`](https://github.com/MoTruong/cinema-ticket-booking-system/actions/runs/52065718955)
- **Thời điểm chạy:** `2026-12-27T05:57:05Z`
- **Trạng thái tổng thể:** **PASS (`success`) — 9/9 jobs**

| Job | Trạng thái | Ghi chú |
|---|---|---|
| `Format check` | **PASS** | `npm run format:check` |
| `Typecheck` | **PASS** | `npm run typecheck` |
| `ESLint` | **PASS** | `npm run lint` |
| `Build` | **PASS** | `npm run build` |
| `Vitest` | **PASS** | `npm test` + upload artifact `api-coverage` |
| `OpenAPI lint` | **PASS** | `generate:openapi` + `git diff --exit-code` + `lint:openapi` |
| `Security audit` | **PASS** | `npm audit --audit-level=high --include=dev` |
| `API Integration Tests (PostgreSQL 17)` | **PASS** | Chạy đủ 9/9 `services/api/tests/*.db.test.ts` trên `postgres:17`, 0 skipped |
| `E2E Tests (Docker Compose + Playwright)` | **PASS** | Dựng stack Compose cô lập (`AUTH_LOGIN_RATE_LIMIT_MAX=60` khi `NODE_ENV=test`), chạy `npm run test:e2e` (L2, L3, L4, `movie-search`), che log nhạy cảm và upload artifact |

### Artifacts của Run `#52065718955`

- `playwright-e2e-artifacts` (`244,984` bytes, `expired: false`) — chứa `playwright-report/`, `test-results/junit.xml`, `test-results/e2e-metadata.txt`, `test-results/compose-e2e-ps.txt`, `test-results/compose-e2e.log` (đã sanitize).
- `api-coverage` (`338,958` bytes, `expired: false`).

---

## 2. Kết quả Workflow `Deploy Web to Vercel`

- **Workflow:** `Deploy Web to Vercel` ([`.github/workflows/deploy-vercel.yml`](../.github/workflows/deploy-vercel.yml))
- **Run ID trên `a7aaf93`:** [`52065718941`](https://github.com/MoTruong/cinema-ticket-booking-system/actions/runs/52065718941) — **FAIL (`failure`)**
- **Nguyên nhân:** `Error: Can't build deployment dpl_9Fmh4rEvSAmS294vywxZbg3kZaoj. The commit author doesn't have access to this team. Block Code: TEAM_ACCESS_REQUIRED`.
- **Run thành công gần nhất trên Vercel:** [`52060317653`](https://github.com/MoTruong/cinema-ticket-booking-system/actions/runs/52060317653) tại commit `875c4b2ace24a50bd1f0a25bbac733b616f1d388` (`2026-12-27T05:03:32Z`).

---

## 3. Kết quả kiểm tra cục bộ trên Stack sạch từ `.env.example` (`ctbs-release-check`)

Chạy trực tiếp trên nhánh `docs/release-check` (commit nền `a7aaf93`):

- `npm run format:check`, `npm run typecheck`, `npm run lint`: **PASS**.
- `npx playwright test` (7 tests, 1 worker, thời gian `20.7s`): **7 passed / 0 failed / 0 skipped**:
  - `e2e/auth-registration.spec.ts` (L2): **PASS** (`4.3s`)
  - `e2e/customer.spec.ts` (L3 — 2 ca): **PASS** (`2.9s`, `2.0s`)
  - `e2e/guest.spec.ts` (L4 — 3 ca): **PASS** (`2.4s`, `984ms`, `1.3s`)
  - `e2e/movie-search.spec.ts` (TC01–TC12): **PASS** (`3.4s`)
- **Lưu ý phạm vi:** L1 (`e2e/admin-setup.spec.ts`, PR S3-25) và L5 (`e2e/operations.spec.ts`, PR #77) chưa merge vào `main` tại `a7aaf93`, nên chưa nằm trong lần chạy E2E trên `main`.

---

## 4. Đối chiếu CI SHA vs Cloud SHA

| Thành phần | Commit SHA | Trạng thái |
|---|---|---|
| **CI (`main`)** | `a7aaf937792c9ec8be1d32a69c1d277a00175dd3` | **PASS** (9/9) |
| **Vercel Frontend** | `875c4b2ace24a50bd1f0a25bbac733b616f1d388` | **MISMATCH** |
| **Render API / Payment / Notification** | `2ccbafd4f20a8e76dfd5fa144aed87caa9071411` (deploy gần nhất trên GitHub API) | **MISMATCH / DOWN (`502 no-deploy`)** |
