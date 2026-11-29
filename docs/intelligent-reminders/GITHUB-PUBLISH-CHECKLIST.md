# GitHub publication checklist

This branch is prepared for review but has not been pushed. The official
`MTES-MCT` remotes remain read-only references; never push this feature branch
there unless the repository owner explicitly requests it.

Before publication under the author's account:

1. Create or select the intended public/private repository for the API fork.
2. Add the frontend fork as a paired repository and keep the same branch name
   in both repositories.
3. Set the new `origin` URL only in the local clone being published.
4. Review `git diff` and secret scanning results.
5. Push the branch and open a review request with the root functional,
   technical, security, test, demo, and limitation documents attached or
   linked.
6. Publish no `.env`, VAPID private key, token, real employee record, or
   production database URL.

The local evidence files outside the two repositories are convenience copies;
the authoritative GitHub-facing guides are the files in this directory and in
`mobilic/docs/intelligent-reminders/`.
