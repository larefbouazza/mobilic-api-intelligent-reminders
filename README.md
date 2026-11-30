# Tokrize Temps Pro — API

API indépendante de suivi du temps de travail, destinée aux salariés et aux
gestionnaires d'entreprise. Elle gère les comptes, sociétés, missions,
activités, pauses, validations, exports et rappels intelligents.

> Ce dépôt n'est ni un service de l'État français, ni une application
> officiellement agréée. Il est dérivé d'un projet open source antérieur ; les
> licences et mentions de droits d'auteur d'origine sont conservées dans
> [`LICENSE.txt`](LICENSE.txt) et l'historique Git.

Le frontend correspondant se trouve dans
[`larefbouazza/mobilic-intelligent-reminders`](https://github.com/larefbouazza/mobilic-intelligent-reminders).

## État du produit

- Le pilote local salarié/gestionnaire et les rappels sont testables avec des
  données synthétiques : voir le
  [guide du pilote](https://github.com/larefbouazza/mobilic-intelligent-reminders/blob/main/docs/intelligent-reminders/PILOT.md).
- La checklist de mise en production et les blocages connus sont documentés
  dans [`deploy/RELEASE-READINESS.md`](deploy/RELEASE-READINESS.md).
- Le dépôt n'est pas, à lui seul, une installation de production. Il faut un
  serveur applicatif, PostgreSQL, Redis, HTTPS, un service e-mail et des clés de
  notification push propres à Tokrize.

## Architecture

| Processus | Rôle |
| --- | --- |
| `web` | API Flask/GraphQL servie par Gunicorn |
| `worker` | tâches Celery et envoi différé |
| `clock` | planification Celery Beat — une seule instance |
| `workerexports` | génération des exports |
| PostgreSQL | comptes, temps, sociétés et configuration |
| Redis | file de tâches Celery |

Les commandes exactes des quatre processus sont dans [`Procfile`](Procfile).

## Développement local

Prérequis : Python correspondant à [`Pipfile`](Pipfile), Pipenv, PostgreSQL et
Redis. Le fichier [`docker-compose.yml`](docker-compose.yml) sert uniquement au
développement local.

```powershell
docker compose up -d mobilic-db redis
pipenv sync --dev
$env:MOBILIC_ENV = "dev"
$env:FRONTEND_URL = "http://localhost:3000"
$env:CELERY_BROKER_URL = "redis://localhost:6379/0"
$env:DISABLE_EMAIL = "true"
pipenv run flask db upgrade
pipenv run flask run --host 127.0.0.1 --port 5000
```

Ne jamais utiliser les mots de passe locaux de `docker-compose.yml` en
production. Les noms techniques historiques tels que `MOBILIC_ENV` sont gardés
pour compatibilité interne ; ils ne constituent pas une marque affichée.

## Tests essentiels

Une base PostgreSQL de test séparée est obligatoire. Exemple avec la base de
test du Compose local :

```powershell
docker compose up -d mobilic-db-test redis
$env:MOBILIC_ENV = "test"
$env:DATABASE_URL = "postgresql://mobilic-test:mobilic-test@localhost:5433/mobilic-test"
$env:CELERY_BROKER_URL = "redis://localhost:6379/14"
$env:FRONTEND_URL = "http://127.0.0.1:4173"
$env:DISABLE_EMAIL = "true"
$env:DISABLE_PASSWORD_CHECK = "false"
$env:FLASK_SKIP_DOTENV = "1"
pipenv run python -m unittest scripts.test_tokrize_config scripts.test_production_check -v
pipenv run python -m unittest app.tests.test_tokrize_mail app.tests.test_mail_ssti app.tests.test_intelligent_reminders -v
```

Les scripts de pilote `scripts/seed_tokrize_pilot.py` et
`scripts/check_tokrize_pilot.py` ne doivent créer que des données synthétiques
dans une base locale isolée.

## Configuration de production

1. Copier [`deploy/production.env.example`](deploy/production.env.example) vers
   un fichier privé hors du dépôt.
2. Générer chaque secret indépendamment et configurer les comptes e-mail/push
   appartenant à Tokrize.
3. Vérifier la configuration sans afficher les secrets :

   ```sh
   python -m scripts.check_production
   ```

4. Suivre intégralement
   [`deploy/RELEASE-READINESS.md`](deploy/RELEASE-READINESS.md), notamment la
   sauvegarde/restauration, les tests Android/iPhone, l'information des salariés
   et les mentions légales réelles de l'exploitant.

La configuration d'exemple ne contient aucun secret utilisable. Ne jamais
commettre de fichier `.env` rempli, de sauvegarde ou de données d'entreprise.

## Sécurité et confidentialité

- Les origines navigateur autorisées sont limitées à `FRONTEND_URL`.
- Les cookies d'authentification de production utilisent `SameSite=Strict` et
  le jeton d'accès expire après une heure.
- Les liens d'invitation restent accessibles avant connexion uniquement avec
  leur jeton secret ; les données de société exigent une authentification.
- Les droits salarié/gestionnaire sont contrôlés côté API, pas seulement dans
  l'interface.

Ces contrôles et les tests automatisés réduisent les risques mais ne constituent
ni audit de sécurité complet, ni certification juridique, ni garantie
d'acceptation par une boutique d'applications.

## Licence

Voir [`LICENSE.txt`](LICENSE.txt). Conserver le fichier de licence et les
mentions de droits d'auteur lors de toute redistribution.
