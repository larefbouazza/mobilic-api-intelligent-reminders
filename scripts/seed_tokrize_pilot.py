"""Create synthetic accounts only in the dedicated local Tokrize pilot."""

import os
from datetime import datetime, timezone

from sqlalchemy.engine.url import make_url

from app import app, db
from app.domain.gender import Gender
from app.domain.regulations import get_default_business
from app.models import Company, User
from app.models.intelligent_notification import IntelligentNotificationSettings
from app.models.user_agreement import UserAgreement, UserAgreementStatus
from app.seed import CompanyFactory, UserFactory
from app.tests.helpers import init_businesses_data, init_regulation_checks_data
from config import MOBILIC_ENV


def seed():
    database = make_url(app.config["SQLALCHEMY_DATABASE_URI"])
    if (
        MOBILIC_ENV != "dev"
        or database.host not in {"localhost", "127.0.0.1"}
        or database.database != "tokrize-pilot"
        or not app.config["DISABLE_EMAIL"]
        or app.config["DISABLE_PASSWORD_CHECK"]
    ):
        raise RuntimeError("Use the isolated local tokrize-pilot database and real password checks")
    password = os.environ["TOKRIZE_PILOT_PASSWORD"]
    if len(password) < 14:
        raise RuntimeError("Set TOKRIZE_PILOT_PASSWORD to at least 14 characters")

    with app.app_context():
        init_businesses_data()
        init_regulation_checks_data()
        for company_name, people in (
            ("Tokrize Pilote A", [("manager", "Morgan", True), ("worker", "Camille", False),
                                  ("late", "Alex", False)]),
            ("Tokrize Pilote B", [("other-manager", "Sacha", True)]),
        ):
            company = Company.query.filter_by(usual_name=company_name).one_or_none()
            if company is None:
                company = CompanyFactory.create(
                    usual_name=company_name, siren=None, business=get_default_business()
                )
            company.number_workers = max(1, sum(not manager for _, _, manager in people))
            db.session.commit()
            if not IntelligentNotificationSettings.query.filter_by(company_id=company.id).first():
                db.session.add(IntelligentNotificationSettings(company_id=company.id, enabled=True))
                db.session.commit()
            for alias, first_name, manager in people:
                email = f"{alias}@tokrize.test"
                user = User.query.filter_by(email=email).one_or_none()
                if user is None:
                    user = UserFactory.create(
                        email=email,
                        password=password,
                        first_name=first_name,
                        last_name="Pilote",
                        gender=next(iter(Gender)),
                        post__company=company,
                        post__has_admin_rights=manager,
                    )
                else:
                    user.password = password
                user.password_update_time = datetime.now(timezone.utc)
                db.session.commit()
                UserAgreement.get_or_create(user.id, initial_status=UserAgreementStatus.ACCEPTED)
    print("Two pilot companies and four isolated accounts are ready.")


if __name__ == "__main__":
    seed()
