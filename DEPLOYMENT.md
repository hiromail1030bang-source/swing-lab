# Render deployment

The GitHub Pages site only serves the static frontend. Deploy the app through Render to serve both the frontend and API from one HTTPS origin.

1. Push the project, including `render.yaml`, to the `main` branch of `hiromail1030bang-source/swing-lab`.
2. In Render, choose **New → Blueprint**, connect that GitHub repository, and deploy the `render.yaml` blueprint.
3. Set `OPENAI_API_KEY` in the Render service's environment settings. Never put the key in this repository or in frontend code.
4. Open the HTTPS URL shown by Render on the phone. The app and its `/api` routes are served from that same URL.

Email reports also require `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM`. These can be added later in the Render environment settings; email sending will report that it is not configured until then. Do not enter secrets in this file.
