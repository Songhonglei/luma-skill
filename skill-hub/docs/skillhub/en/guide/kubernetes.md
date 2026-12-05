# Kubernetes Deployment: Kustomize Configuration and Verification

[简体中文](../../guide/kubernetes.md) · **English**

This page follows the Kustomize manifests under `deploy/k8s/`. Helm is a separate deployment path: use the [Chart README (Chinese)](https://github.com/Songhonglei/luma-skill/blob/main/skill-hub/charts/skillhub/README.md) for values, Secrets and upgrades. Choose one path for an installation; do not apply both resource sets to the same release. Return to the [Docker deployment guide](./deployment.html) for that deployment path.

## Prerequisites

- Kubernetes cluster (v1.24+)
- kubectl configured and connected to the cluster
- nginx ingress controller installed (optional, for domain access)
- Default StorageClass configured (for PVC)

## Directory Structure

```
deploy/k8s/
├── base/                          # Base configuration (shared by all scenarios)
│   ├── kustomization.yaml
│   ├── configmap.yaml
│   ├── secret.yaml.example
│   ├── services.yaml
│   ├── backend-deployment.yaml
│   ├── frontend-deployment.yaml
│   ├── scanner-deployment.yaml
│   └── ingress.yaml
│
└── overlays/
    ├── with-infra/                # Full deployment (with built-in database)
    │   ├── kustomization.yaml
    │   ├── postgres-statefulset.yaml
    │   └── redis-statefulset.yaml
    │
    └── external/                  # External database
        └── kustomization.yaml
```

## Quick Start

All relative paths below use `deploy/k8s` in the repository as the working directory. Configure the Secret, then inspect `kubectl kustomize overlays/with-infra/` locally; rendered output may contain secrets. Applying manifests creates resources and backend startup runs database migrations.

### 1. Create Namespace

```bash
kubectl create namespace skillhub
```

### 2. Configure Secret

```bash
cd deploy/k8s

# Copy example file
install -m 600 base/secret.yaml.example base/secret.yaml

# Replace the database password, admin password, and signing secret.
# Use openssl rand -hex 32 to generate an independent signing secret.
```

**Secret Configuration Items**:

| Key | Description | Required |
|---|---|---|
| spring-datasource-url | PostgreSQL connection URL | Yes |
| spring-datasource-username | Database username | Yes |
| spring-datasource-password | Database password | Yes |
| bootstrap-admin-password | Admin password | Yes |
| download-anon-cookie-secret | Random secret of at least 32 characters for anonymous downloads | Yes |
| oauth2-github-client-id | GitHub OAuth ID | No |
| oauth2-github-client-secret | GitHub OAuth secret | No |
| skill-scanner-llm-api-key | LLM API key | No |
| skill-scanner-llm-base-url | Local/custom LLM service base URL | No |
| skill-scanner-llm-model | LLM model name used by the scanner | No |

Apply the completed Secret separately. The current Kustomization does not include `base/secret.yaml`; copying the file does not create it in the cluster:

```bash
kubectl apply -n skillhub -f base/secret.yaml
```

Leave OAuth keys commented out for disabled providers. Set both credentials for an enabled provider. In `base/configmap.yaml`, set `public-base-url` to the URL users open and set `cluster-domain` if your cluster uses a custom DNS domain.

### 3. Configure Images and Choose a Deployment Method

The default Server and Web references are for locally imported images. When using a [fixed Release](https://github.com/Songhonglei/luma-skill/releases), verify the archive and read the image references in `release.json`. Add these entries to the selected overlay, replace the digest placeholders, and set `service-version` in `base/configmap.yaml`.

```yaml
images:
  - name: localhost/luma-skill-hub/skillhub-server
    newName: ghcr.io/songhonglei/luma-skill/skillhub-server
    digest: sha256:<Server digest>
  - name: localhost/luma-skill-hub/skillhub-web
    newName: ghcr.io/songhonglei/luma-skill/skillhub-web
    digest: sha256:<Web digest>
```

**Option 1: Full Deployment (with PostgreSQL + Redis)**

For a fresh environment. The Server waits for the bundled PostgreSQL service before starting.

```bash
kubectl apply -k overlays/with-infra/
```

**Option 2: Use External Database**

Suitable for environments with existing PostgreSQL and Redis:

1. Modify Redis configuration in `base/configmap.yaml`:
```yaml
redis-host: your-redis-host
redis-port: "6379"
```

2. Modify database connection in `base/secret.yaml`:
```yaml
spring-datasource-url: jdbc:postgresql://your-postgres-host:5432/skillhub
```

3. Deploy:
```bash
kubectl apply -k overlays/external/
```

### 4. Verify Deployment

```bash
# Check Pod status
kubectl get pods -n skillhub

# Wait for all Pods to be ready
kubectl wait --for=condition=ready pod --all -n skillhub --timeout=300s
```

### 5. Access Services

**Option 1: Port Forwarding (recommended for local testing)**

```bash
# Frontend
kubectl port-forward svc/skillhub-web -n skillhub 8080:80
```

From a second terminal, verify the Web-to-API connection before signing in. Use your actual address for Ingress or a custom base path.

```bash
curl -fsS --noproxy '*' --max-time 10 -o /dev/null -w 'HTTP %{http_code}\n' \
  http://localhost:8080/api/v1/auth/providers
```

When testing through a port-forward, run it again if the Web Pod is replaced.

**Option 2: Ingress Domain Access**

Modify the domain in `base/ingress.yaml`:
```yaml
spec:
  rules:
    - host: your-domain.com  # Change to your domain
```

```bash
kubectl apply -k overlays/with-infra/  # or overlays/external/
```

## Restricted networks

For an existing single-node K3s cluster, download the matching `x86_64` or `arm64` offline archive from [GitHub Releases](https://github.com/Songhonglei/luma-skill/releases). Verify and extract it, then run these commands on the node:

```bash
bash load-offline-images.sh k3s
bash deploy/k8s/preflight.sh "$context" --local-images offline-images.json
```

Set `context` to the target Kubernetes context. Configure the Secret and public URL, then apply the packaged `deploy/k8s/overlays/preloaded` overlay. On a fresh air-gapped host, prepare the matching K3s binary and system image archive separately. See the [K3s air-gap guide](https://docs.k3s.io/installation/airgap).

Prepare all five images (Server, Web, scanner, PostgreSQL, and Redis) on a connected host. Keep the release's application digests and verify runnable manifests for the target platforms when copying to a private registry. Record the exact references used by the deployment. Map the private references through `images` in `overlays/with-infra` and verify the rendered init container as well as the main containers.

On clusters with preloaded images, configure the exact references in `overlays/preloaded`. This overlay uses `imagePullPolicy: Never` for all workloads and the PostgreSQL wait container. Import the required images on every eligible node. If a Pod reports `ErrImageNeverPull`, inspect the scheduled node and the expected reference, then import that image before retrying. Prepare platform services such as K3s system images separately. See [K3s image import](https://docs.k3s.io/add-ons/import-images).

## Backup and restore

Use `snapshot.sh` for bundled PostgreSQL and local skill files in the `with-infra` or `preloaded` overlay. It writes the database dump and local volume files to one directory on the operator's machine, along with SHA-256 checksums, the source namespace, and image references. Treat the snapshot as private data. Back up the overlay and Secrets separately through your usual secure process. Redis sessions are excluded. Use the storage or database provider's backup procedure for external PostgreSQL or object storage.

Run these commands from `deploy/k8s`. Use `kubectl config get-contexts` to confirm the cluster. Set `context`, the source namespace `source_ns`, the recovery namespace `target_ns`, and a new snapshot path `snapshot_dir`. Your account needs access to read namespaces, Deployments, ConfigMaps, and Pods, to create, wait for, access, and clean up snapshot Pods, and to access `postgres-0`.

### Back up

During a maintenance window, pause external writes and controllers that change replica counts. Let active reviews and scans finish. `backup-managed` scales Server and GitHub Sync (if deployed) to zero, waits for their Pods to exit, takes the backup, then restores the previous replica counts. It attempts to restore replica counts even if backup or verification fails. If you manage the write pause yourself, use `backup` after stopping the writers.

```bash
bash snapshot.sh backup-managed "$context" "$source_ns" "$snapshot_dir"
bash snapshot.sh verify "$snapshot_dir"
```

Restore only verified snapshots. After a failure, check the source workloads and retry with a new snapshot directory. Resume external jobs after confirming the source is running again.

### Restore to a new namespace

1. Use a new namespace and empty PVCs. Copy the source overlay, set the new namespace, and add the replica override below to keep Server stopped when first applying resources. Set `bootstrap-admin-enabled: "false"` and a new `public-base-url` in the target ConfigMap. Use the Server and PostgreSQL image references from the snapshot.

   ```yaml
   replicas:
     - name: skillhub-server
       count: 0
   ```

2. Create the target namespace and its private Secret. Verify that the database connection points to the target database. Apply the recovery overlay and keep Server at zero replicas. Leave Ingress traffic and external jobs disabled during recovery.
3. Run the restore. It checks the snapshot, PVCs, empty database, and empty skill directory, then imports data, starts one Server replica, and checks the Web API through a temporary local port forward.

   ```bash
   bash snapshot.sh restore-start "$context" "$target_ns" "$snapshot_dir"
   ```

   After success, update the overlay to the intended replica count. If the database restore succeeds and file extraction fails, keep the failed environment for diagnosis and retry with a fresh target. If import completes and only startup or the Web probe fails, fix the existing target and run `bash snapshot.sh probe "$context" "$target_ns"`. Use `restore` when you need to manage import and startup as separate steps.
4. Sign in with an existing account and check permissions, review records, and historical ZIP checksums. With a test account, publish, scan, review, and download a new version before switching traffic. For upgrades, complete same-version recovery verification before running database migrations.

## Deployment Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        skillhub namespace                    │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐  │
│  │ skillhub-web│  │skillhub-    │  │ skillhub-scanner    │  │
│  │  (frontend) │  │  server     │  │    (scanner)        │  │
│  │   :80       │  │  (backend)  │  │     :8000           │  │
│  └─────────────┘  │   :8080     │  └─────────────────────┘  │
│                   └──────┬──────┘                            │
│                          │                                   │
│         ┌────────────────┴────────────────┐                  │
│         │         with-infra only          │                 │
│         │  ┌─────────────┐  ┌───────────┐ │                 │
│         │  │  postgres-0 │  │  redis-0  │ │                 │
│         │  │   :5432     │  │   :6379   │ │                 │
│         │  └─────────────┘  └───────────┘ │                 │
│         └─────────────────────────────────┘                 │
│                                                              │
│  ┌─────────────────────────────────────────────────────────┐ │
│  │              PersistentVolumeClaims                      │ │
│  │  - skillhub-storage-pvc (10Gi)                          │ │
│  │  - postgres-data-postgres-0 (10Gi) - with-infra only    │ │
│  │  - redis-data-redis-0 (5Gi) - with-infra only           │ │
│  └─────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
```

## Configuration Reference

### ConfigMap Items

| Key | Default | Description |
|---|---|---|
| redis-host | redis | Redis host address |
| cluster-domain | cluster.local | Kubernetes cluster DNS domain |
| public-base-url | http://localhost:8080 | URL users open |
| service-version | unknown | Corresponding release version |
| redis-port | 6379 | Redis port |
| storage-base-path | /var/lib/skillhub/storage | Skill storage path |
| skillhub-storage-provider | local | Storage type (local/s3) |
| skill-scanner-enabled | true | Enable scanner |
| skill-scanner-url | http://skillhub-scanner:8000 | Scanner URL |
| skill-scanner-mode | upload | Scan mode |
| bootstrap-admin-enabled | true | Create default admin |
| bootstrap-admin-user-id | docker-admin | Admin user ID |
| bootstrap-admin-username | admin | Admin username |
| bootstrap-admin-display-name | Platform Admin | Admin display name |
| bootstrap-admin-email | admin@example.com | Admin email |
| session-cookie-secure | false | Set to true for HTTPS |

### Storage Configuration

**Local Storage (Default)**

Uses local file storage by default, data is stored in PVC `skillhub-storage-pvc`.

**S3/OSS Storage**

For production, S3-compatible object storage is recommended:

1. Modify ConfigMap:
```yaml
skillhub-storage-provider: s3
```

2. Add to Secret:
```yaml
skillhub-storage-s3-access-key: your-access-key
skillhub-storage-s3-secret-key: your-secret-key
```

3. Add environment variables to backend-deployment.yaml:
```yaml
- name: SKILLHUB_STORAGE_S3_ENDPOINT
  value: https://s3.amazonaws.com
- name: SKILLHUB_STORAGE_S3_BUCKET
  value: skillhub-prod
- name: SKILLHUB_STORAGE_S3_REGION
  value: us-east-1
```

### PostgreSQL data-directory compatibility

The `with-infra` overlay checks the PostgreSQL PVC root at startup. If `PG_VERSION` already exists there, the legacy root-level cluster remains in use. Otherwise, a new cluster is initialized under `pgdata/`, avoiding the `lost+found` directory that can block `initdb` on a fresh ext4 volume. Existing installations do not need to move their database files during upgrade.

When rolling back to an older manifest without this detection, keep the current startup command or set `PGDATA=/var/lib/postgresql/data/pgdata` explicitly if the cluster lives under `pgdata/`. Do not move an active database directory back to the PVC root by hand.

### Image Reference

| Component | Image |
|---|---|
| Backend | localhost/luma-skill-hub/skillhub-server:local |
| Frontend | localhost/luma-skill-hub/skillhub-web:local |
| Scanner | ghcr.io/iflytek/skillhub-scanner:v0.2.28 |
| PostgreSQL | postgres:16-alpine |
| Redis | redis:7-alpine |

## Default Admin

On first startup, if `bootstrap-admin-enabled` is `true`, the system will automatically create an admin account:

- Username: `admin`
- Password: Configured in `secret.yaml` as `bootstrap-admin-password`

**Security Note**: Please change the default password immediately after first login.

## Troubleshooting

### Pod Stuck in Pending

```bash
# Check PVC binding
kubectl get pvc -n skillhub

# Check node resources
kubectl describe node <node-name>
```

### Image Pull Failure

Create a pull Secret from a protected Docker authentication file with an `auths` entry for the registry. Reference `skillhub-registry` in `spec.template.spec.imagePullSecrets` for each Deployment or StatefulSet that pulls private images.

```bash
kubectl -n skillhub create secret generic skillhub-registry \
  --type=kubernetes.io/dockerconfigjson \
  --from-file=.dockerconfigjson="$registry_config_file"
```

### Database Connection Failure

```bash
# Check PostgreSQL status
kubectl logs postgres-0 -n skillhub

# Check Secret configuration
kubectl describe deployment skillhub-server -n skillhub
```

### View Logs

```bash
# Backend logs
kubectl logs -l app.kubernetes.io/name=skillhub-server -n skillhub -f

# Frontend logs
kubectl logs -l app.kubernetes.io/name=skillhub-web -n skillhub -f

# Scanner logs
kubectl logs -l app.kubernetes.io/name=skillhub-scanner -n skillhub -f
```

## Cleanup

Run only after retiring the instance and backing up its database and skill storage. Namespace deletion removes its resources and PVCs; underlying data retention depends on the storage reclaim policy.

```bash
# Delete all resources
kubectl delete -k overlays/with-infra/  # or overlays/external/

# Delete namespace
kubectl delete namespace skillhub
```

## Optional Configuration and Upgrades

Keep the original public URL and signing secret during upgrades. If your own overlay supplies them, verify the values match before migrating them to `public-base-url` and `download-anon-cookie-secret`. Keep the public URL, Ingress host, TLS and secure-cookie settings aligned.

If an old Secret contains blank OAuth keys, run `kubectl edit secret skillhub-secret -n skillhub`, remove the Client ID and secret keys for disabled providers from `data`, then roll the Deployment. For external standalone Redis, remove any legacy blank Sentinel keys. The `with-infra` overlay runs standalone Redis and ignores leftover Sentinel and Cluster settings.

For S3 storage, also map the Secret keys `skillhub-storage-s3-access-key` and `skillhub-storage-s3-secret-key` through `secretKeyRef` to `SKILLHUB_STORAGE_S3_ACCESS_KEY` and `SKILLHUB_STORAGE_S3_SECRET_KEY`. Merely adding keys to a Secret does not inject them into the process. Explicitly wire settings absent from the base manifest, including Suite review and Bundle confirmation controls; Compose defaults do not apply here.

## Upgrade and verify

1. Pin application images by digest in the selected overlay. Preserve the previous version and overlay, and back up the database, storage and private Secrets.
2. Render the selected overlay locally. Check images, environment references, Ingress, PVCs and namespace; do not publish rendered Secrets.
3. Apply configuration, wait for `kubectl rollout status deployment/skillhub-server -n skillhub`, then inspect Pod events and logs. ConfigMap/Secret changes do not automatically refresh running process environments; roll affected Deployments during an appropriate maintenance window.
4. From the actual entrypoint, verify login, search, a test publication and its scan/review, and an exact-version download. Ready probes alone do not establish business acceptance.
5. For a failed upgrade, inspect migrations and dependencies before rollback. Check schema compatibility and retain PVCs; deleting a namespace is not a retry procedure.

For `CreateContainerConfigError`, check that referenced Secrets and required keys exist. For `CrashLoopBackOff`, inspect startup logs. For `Pending`, check PVCs and scheduling capacity. Do not expose Secret data during troubleshooting.

A separate [Helm Chart](https://github.com/Songhonglei/luma-skill/tree/main/skill-hub/charts/skillhub) is available. Follow its README for values, Secrets and dependencies rather than mixing Helm instructions with this guide's Kustomize paths.
