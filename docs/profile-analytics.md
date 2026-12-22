# Profile analytics setup

The profile README contains an automatically refreshed aggregate snapshot. The collector intentionally prints totals only; it never prints repository names, descriptions, URLs, or workflow names.

## Default mode

No setup is required. The scheduled workflow uses its built-in `GITHUB_TOKEN` and reports only this profile repository. It runs weekly and can also be started manually from the Actions tab.

## Optional account-wide mode

To include repositories owned by this account, including private repositories you explicitly authorize:

1. Create a fine-grained personal access token in GitHub.
2. Set the resource owner to your account and select the repositories you want included (all owned repositories if you want full coverage).
3. Grant only:
   - **Metadata: Read-only**
   - **Actions: Read-only**
4. Add it to this repository as an Actions secret named `PROFILE_STATS_TOKEN`.

The workflow uses that token only to read repository metadata and Actions run history. The normal `GITHUB_TOKEN` remains responsible for committing the generated README update.

Do not paste the token into chat, commit it, or put it in a workflow file. You can skip this step and keep the default current-repository-only mode.

## What is counted

- Owned repositories visible to the token, split into public/private totals
- Aggregate stars and forks
- GitHub Actions runs created in the previous 30 days, grouped by success/failure/cancelled

The collector caps repository pagination and run-history pagination to keep API usage predictable. It does not collect source code, commit messages, workflow names, or private project names.

## Refreshing

- Automatic: every Monday at 04:23 UTC
- Manual: Actions → Refresh profile analytics → Run workflow

If the collector fails, the workflow stops before committing, so the last successful README snapshot remains intact.
