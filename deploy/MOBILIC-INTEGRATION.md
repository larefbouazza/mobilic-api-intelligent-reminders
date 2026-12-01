# Official Mobilic integration — implementation and remaining acceptance gates

Reviewed 2026-12-01. The copied Mobilic API is an **independent database**.
The inherited OAuth/third-party endpoints accept clients of this fork; they do
not send this fork's records to the official government service.

## Implemented in this change

`integrations/mobilic/client.py` is an outbound, server-only adapter for the
published GraphQL API: identity read, mission creation, real-time activity
change, activity edit (including break start), and mission end. It defaults
to the official sandbox, uses X-CLIENT-ID plus an employment or user token,
blocks redirects, bounds response size, applies a timeout, rejects partial
GraphQL errors and does not retry ambiguous writes. Tokens are never printed.

`python -m scripts.check_mobilic_connection` is a read-only identity probe.
Supply MOBILIC_OFFICIAL_CLIENT_ID, MOBILIC_OFFICIAL_TOKEN and optionally
MOBILIC_OFFICIAL_TOKEN_TYPE=employment|user through a private environment.
MOBILIC_OFFICIAL_ENV defaults to sandbox. The production flag
MOBILIC_OFFICIAL_PRODUCTION_AUTHORIZED=true is an operator assertion, **not**
an approval issued by Mobilic. Set it only after actual habilitation.
No live probe or write has been performed; no credentials have been provided.

## Required application work before claiming automatic synchronization

The adapter is not yet attached to the local activity mutations. Do not enable
it by just putting API credentials in environment variables. Complete:

1. Register the software with Mobilic; obtain sandbox client ID and test users.
   Add a company connection screen with official company ID and access status.
   Add employee consent/account linkage and revocation handling. Keep official
   user/company/employment IDs distinct from local database IDs.
2. Store per-employment tokens encrypted server-side with a separate key;
   expose only connection status. Enforce company isolation on every operation.
   A single global employee token must never serve all companies.
3. Persist an outbox event in the same transaction as each local user action,
   including creation, activity switches, break starts/ends, corrections,
   cancellation, mission locations/odometer/vehicle, and employee/manager
   validations. Preserve the original user-action timestamp and actor.
4. Serialize sends per employment/mission; persist the returned official IDs
   before dependent actions. Never send local IDs to official endpoints.
   Use bounded backoff for known retryable read/rate-limit failures. After an
   ambiguous write (timeout/disconnect), reconcile official history first;
   do not assume an API idempotency key exists or resend blindly.
5. Display `not connected`, `awaiting consent`, `pending`, `confirmed`,
   `access revoked`, `needs reconciliation` and last acknowledged time. A local
   save, HTTP 200, or reminder notification is not synchronization evidence.
6. Obtain the control QR from the **official** API under the employee's consent;
   do not present this fork's independently signed QR as an official record.
7. Complete sandbox acceptance: two companies, multiple employees, denied and
   revoked consent, offline/reconnect, duplicate delivery, ambiguous timeouts,
   modifications/validations and end-to-end reconciliation against Mobilic.
   Then have the workflow validated by Mobilic and request production access.

## Human steps (external access and attestations)

- Contact interfacage@beta.gouv.fr to request the integration meeting and
  sandbox client ID. An unsent draft is below.
- Complete the publisher's habilitation at
  https://datapass.api.gouv.fr/formulaires/api-mobilic/demande/nouveau .
- Each company and employee must supply the required authorization; nobody can
  fabricate or pre-accept that consent for them.
- Provide actual hosting access and verified sender/operating-entity details.
  Cloudflare Containers reports that this account needs a paid Workers plan;
  no upgrade or purchase was made. A domain alone is not Python hosting.

## Unsent contact draft

Objet : Demande d'interfaçage de Tokrize Temps Pro avec l'API Mobilic

Bonjour,

Je développe Tokrize Temps Pro, un logiciel indépendant destiné aux entreprises
de livraison et à leurs salariés, à partir du code ouvert de Mobilic. Nous y
ajoutons notamment des rappels de début de service, de pause et de fin de
service, ainsi qu'un suivi des alertes pour le gestionnaire.

Nous souhaitons que les saisies des salariés dans Tokrize soient transmises à
Mobilic, avec leur consentement, sans double saisie. Nous ne présentons pas
actuellement notre application comme interfacée ou habilitée.

Pourrions-nous organiser un premier échange afin de valider le workflow prévu,
obtenir un accès au bac à sable et connaître les étapes de l'habilitation ?
Notre site de démonstration est https://tokrize.com.

Cordialement,
Bouazza LAREF

## Official references checked on 2026-12-01

- https://developers.mobilic.beta.gouv.fr/processus-dinterfacage
- https://developers.mobilic.beta.gouv.fr/guides/authentification
- https://developers.mobilic.beta.gouv.fr/guides/effectuer-une-requete-a-lapi
- https://developers.mobilic.beta.gouv.fr/guides/enregistrement-des-activites
- https://developers.mobilic.beta.gouv.fr/workflow-a-respecter
