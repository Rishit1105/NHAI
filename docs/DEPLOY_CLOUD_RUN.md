# Deploying the public demo to Google Cloud Run

Every push to `main` builds one container (the frontend and the API together), checks that it starts, and deploys it to Cloud Run. The link stays the same across deploys, for example `https://pramaan-xxxxxxxxxx-el.a.run.app`.

The workflow is [.github/workflows/deploy-cloudrun.yml](../.github/workflows/deploy-cloudrun.yml) and the image is [deploy/cloudrun.Dockerfile](../deploy/cloudrun.Dockerfile). Until the one-time setup below is done, the workflow only builds and tests the image.

## What the public copy is

- **Synthetic DPRs only.** The NHAI sample, the NH-753B corridor built from it, the review cache and the local database are kept out of the image by [deploy/cloudrun.Dockerfile.dockerignore](../deploy/cloudrun.Dockerfile.dockerignore). The app opens on NH-66.
- **The sidebar badge says "Public demo · synthetic DPRs only"** instead of "Data never leaves this machine", because on a cloud host that would not be true.
- **Nothing is kept between restarts.** Cloud Run's disk lives in memory. Officer decisions, uploads and the audit log are lost when the instance stops; the synthetic reviews are rebuilt into the image, so they are always there.
- **It sleeps when nobody uses it.** The first visit after a quiet spell takes a few seconds.
- **Uploads above 32 MB fail.** Cloud Run limits a request to 32 MB. A full DPR package is larger; the demo does not need uploads.
- **Sahayak's free-form answers are off.** There is no local language model on Cloud Run; fact answers still work.
- **Sign-in is off** until a user exists. Anyone with the link acts as an admin of the demo copy, which holds only synthetic data and is wiped on restart.

## One-time setup (about 15 minutes)

You need a Google account with a payment method. Cloud Run's free allowance covers a demo, but Google requires a card on the billing account. Set a budget alert (step 6) so you hear about any charge.

The commands run in **Google Cloud Shell** (the `>_` button at the top of https://console.cloud.google.com), so nothing needs installing.

**1. Create a project and pick a region.** Mumbai is `asia-south1`.

```bash
PROJECT=pramaan-demo-$RANDOM
REGION=asia-south1
gcloud projects create $PROJECT
gcloud config set project $PROJECT
echo $PROJECT
```

Keep the project id that the last command prints.

**2. Link billing to the project.** Open https://console.cloud.google.com/billing/linkedaccount, pick the project, and link your billing account.

**3. Turn on the services and make a place for the images.**

```bash
gcloud services enable run.googleapis.com artifactregistry.googleapis.com
gcloud artifacts repositories create pramaan --repository-format=docker --location=$REGION
```

Then keep only the three newest images, so storage stays inside the free 0.5 GB:

```bash
cat > keep.json <<'JSON'
[{"name": "keep-3", "action": {"type": "Keep"}, "mostRecentVersions": {"keepCount": 3}},
 {"name": "delete-rest", "action": {"type": "Delete"}, "condition": {"tagState": "any"}}]
JSON
gcloud artifacts repositories set-cleanup-policies pramaan --location=$REGION --policy=keep.json
```

**4. Make an account for GitHub to deploy with, and a key for it.**

```bash
SA=github-deploy@$PROJECT.iam.gserviceaccount.com
gcloud iam service-accounts create github-deploy --display-name "GitHub deploy"
for ROLE in roles/run.admin roles/artifactregistry.writer roles/iam.serviceAccountUser; do
  gcloud projects add-iam-policy-binding $PROJECT --member=serviceAccount:$SA --role=$ROLE --condition=None
done
gcloud iam service-accounts keys create key.json --iam-account=$SA
cat key.json
```

Copy the whole JSON that `cat` prints, then delete the file with `rm key.json`.

**5. Give GitHub the key and the project id.** Only the repository owner can do this. In the repository on GitHub, open **Settings → Secrets and variables → Actions**:

- under **Secrets**, add `GCP_SA_KEY` and paste the JSON;
- under **Variables**, add `GCP_PROJECT` with the project id;
- optional variables: `GCP_REGION` (default `asia-south1`) and `CLOUD_RUN_SERVICE` (default `pramaan`).

**6. Set a budget alert.** Open https://console.cloud.google.com/billing/budgets and create a budget of ₹100 with alerts at 50 %, 90 % and 100 %.

**7. Deploy.** Push to `main`, or open **Actions → Deploy to Cloud Run → Run workflow**. When it finishes, the run's summary shows the link.

## Day to day

- **Every push to `main` redeploys** to the same link. A newer push cancels a deploy still running.
- **The workflow fails before deploying** if the image does not start, or does not serve the app, the API and the NH-66 review.
- **To take the demo down:** `gcloud run services delete pramaan --region=asia-south1`.
- **To run the same image on your own machine:**

  ```bash
  docker build -f deploy/cloudrun.Dockerfile -t pramaan .
  docker run -p 8080:8080 pramaan
  ```

  Then open http://localhost:8080.
