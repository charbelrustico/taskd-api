-- =====================================================================
-- TaskD (IWEY School) - Données de test (local uniquement)
-- Migration 006 : seed idempotent (comptes, compétences, offres, tâches,
-- quiz, candidatures, profils/CV) pour tester le front et l'API en local.
-- Dépend de : 001..005.
-- MOT DE PASSE COMMUN : Motdepasse2026
-- NE PAS APPLIQUER EN PRODUCTION.
-- =====================================================================
BEGIN;

-- ---------------------------------------------------------------------
-- Utilisateurs de test (argon2id, hash généré avec @node-rs/argon2)
-- ---------------------------------------------------------------------
INSERT INTO identity.users
  (id, last_name, first_name, username, profession, phone_number, email, password_hash, accept_cgu)
VALUES
  ('11111111-1111-4111-8111-111111111111', 'Kouassi', 'Amina', 'amina.del', 'Cheffe de projet digital', '+2290197110001', 'delegator@test.taskd', '$argon2id$v=19$m=19456,t=2,p=1$rmKT/KOYfj+3wHXc9MBpWg$PHNLOHAz/6OrePeDYkBoY32aMuimj/InNUHiKktjRVI', true),
  ('22222222-2222-4222-8222-222222222222', 'Houngbo', 'Aïcha Marie', 'aicha.dev', 'Développeuse front-end', '+2290197110002', 'collaborator@test.taskd', '$argon2id$v=19$m=19456,t=2,p=1$rmKT/KOYfj+3wHXc9MBpWg$PHNLOHAz/6OrePeDYkBoY32aMuimj/InNUHiKktjRVI', true),
  ('33333333-3333-4333-8333-333333333333', 'Dossou', 'Jean-Luc', 'jeanluc.both', 'Ingénieur DevOps', '+2290197110003', 'both@test.taskd', '$argon2id$v=19$m=19456,t=2,p=1$rmKT/KOYfj+3wHXc9MBpWg$PHNLOHAz/6OrePeDYkBoY32aMuimj/InNUHiKktjRVI', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO identity.delegators (user_id) VALUES
  ('11111111-1111-4111-8111-111111111111'),
  ('33333333-3333-4333-8333-333333333333')
ON CONFLICT DO NOTHING;

INSERT INTO identity.collaborators (user_id) VALUES
  ('22222222-2222-4222-8222-222222222222'),
  ('33333333-3333-4333-8333-333333333333')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------
-- Référentiel de compétences (aligné sur les filtres du front)
-- ---------------------------------------------------------------------
INSERT INTO offer.skills (id, name) VALUES
  ('aaaa1001-0000-4000-8000-000000000001', 'Web Design'),
  ('aaaa1002-0000-4000-8000-000000000002', 'Java'),
  ('aaaa1003-0000-4000-8000-000000000003', 'Marketing'),
  ('aaaa1004-0000-4000-8000-000000000004', 'DevOps'),
  ('aaaa1005-0000-4000-8000-000000000005', 'Arduino'),
  ('aaaa1006-0000-4000-8000-000000000006', 'IA'),
  ('aaaa1007-0000-4000-8000-000000000007', 'Développement mobile'),
  ('aaaa1008-0000-4000-8000-000000000008', 'UX/UI Design')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- Offres
-- ---------------------------------------------------------------------
INSERT INTO offer.offers (id, name, min_budget, max_budget, currency, description, delegator_id) VALUES
  ('bbbb1001-0000-4000-8000-000000000001', 'Refonte du site vitrine', 200000, 600000, 'XOF', 'Modernisation complète du site institutionnel : design, intégration et contenus.', '11111111-1111-4111-8111-111111111111'),
  ('bbbb1002-0000-4000-8000-000000000002', 'Application mobile de suivi', 500000, 1200000, 'XOF', 'Développement d''une application mobile de suivi des opérations terrain.', '11111111-1111-4111-8111-111111111111'),
  ('bbbb1003-0000-4000-8000-000000000003', 'Audit et automatisation cloud', 300000, 900000, 'XOF', 'Mise en place d''un pipeline CI/CD et durcissement de l''infrastructure.', '33333333-3333-4333-8333-333333333333')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- Tâches publiées (deadline dans le futur)
-- ---------------------------------------------------------------------
INSERT INTO offer.tasks
  (id, name, description, deadline, status, min_budget, max_budget, required_level, places_count, offer_id)
VALUES
  ('cccc1001-0000-4000-8000-000000000001', 'Intégration de la page d''accueil',
   'Intégrer la maquette desktop et mobile de la page d''accueil en HTML/CSS/JS responsive, avec animations légères et accessibilité.',
   now() + interval '30 days', 'published', 100000, 250000, 'expert', 1, 'bbbb1001-0000-4000-8000-000000000001'),
  ('cccc1002-0000-4000-8000-000000000002', 'Création des maquettes Figma',
   'Concevoir les maquettes Figma des pages principales (accueil, services, contact) avec une charte graphique cohérente.',
   now() + interval '45 days', 'published', 80000, 180000, 'intermediate', 1, 'bbbb1001-0000-4000-8000-000000000001'),
  ('cccc1003-0000-4000-8000-000000000003', 'Écran d''authentification mobile',
   'Développer l''écran de connexion et d''inscription de l''application mobile avec validation des champs et gestion des erreurs réseau.',
   now() + interval '60 days', 'published', 200000, 450000, 'confirmed', 1, 'bbbb1002-0000-4000-8000-000000000002'),
  ('cccc1004-0000-4000-8000-000000000004', 'Mise en place du pipeline CI/CD',
   'Configurer un pipeline de build, tests et déploiement automatisé avec conteneurisation et variables d''environnement sécurisées.',
   now() + interval '40 days', 'published', 150000, 400000, 'expert', 1, 'bbbb1003-0000-4000-8000-000000000003')
ON CONFLICT (id) DO NOTHING;

INSERT INTO offer.task_skills (task_id, skill_id) VALUES
  ('cccc1001-0000-4000-8000-000000000001', 'aaaa1001-0000-4000-8000-000000000001'),
  ('cccc1001-0000-4000-8000-000000000001', 'aaaa1008-0000-4000-8000-000000000008'),
  ('cccc1002-0000-4000-8000-000000000002', 'aaaa1008-0000-4000-8000-000000000008'),
  ('cccc1003-0000-4000-8000-000000000003', 'aaaa1007-0000-4000-8000-000000000007'),
  ('cccc1003-0000-4000-8000-000000000003', 'aaaa1002-0000-4000-8000-000000000002'),
  ('cccc1004-0000-4000-8000-000000000004', 'aaaa1004-0000-4000-8000-000000000004')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------
-- Quiz (2 questions sur la tâche 1, 1 question sur la tâche 3)
-- ---------------------------------------------------------------------
INSERT INTO offer.quizzes (id, title, task_id) VALUES
  ('dddd1001-0000-4000-8000-000000000001', 'Quiz intégration front-end', 'cccc1001-0000-4000-8000-000000000001'),
  ('dddd1002-0000-4000-8000-000000000002', 'Quiz développement mobile', 'cccc1003-0000-4000-8000-000000000003')
ON CONFLICT (id) DO NOTHING;

INSERT INTO offer.questions (id, statement, duration_seconds, quiz_id) VALUES
  ('eeee1001-0000-4000-8000-000000000001', 'Quelle propriété CSS permet de rendre une mise en page flexible sur mobile ?', 60, 'dddd1001-0000-4000-8000-000000000001'),
  ('eeee1002-0000-4000-8000-000000000002', 'Quel attribut HTML améliore l''accessibilité d''une image porteuse de sens ?', 60, 'dddd1001-0000-4000-8000-000000000001'),
  ('eeee1003-0000-4000-8000-000000000003', 'Quelle technologie permet de partager un état global dans une application React ?', 60, 'dddd1002-0000-4000-8000-000000000002')
ON CONFLICT (id) DO NOTHING;

INSERT INTO offer.options (id, title, is_correct, question_id) VALUES
  ('ffff1001-0000-4000-8000-000000000001', 'display: grid', false, 'eeee1001-0000-4000-8000-000000000001'),
  ('ffff1001-0000-4000-8000-000000000002', 'flexbox / media queries', true,  'eeee1001-0000-4000-8000-000000000001'),
  ('ffff1001-0000-4000-8000-000000000003', 'float: left', false, 'eeee1001-0000-4000-8000-000000000001'),
  ('ffff1001-0000-4000-8000-000000000004', 'position: fixed', false, 'eeee1001-0000-4000-8000-000000000001'),

  ('ffff1002-0000-4000-8000-000000000001', 'alt', true,  'eeee1002-0000-4000-8000-000000000002'),
  ('ffff1002-0000-4000-8000-000000000002', 'title', false, 'eeee1002-0000-4000-8000-000000000002'),
  ('ffff1002-0000-4000-8000-000000000003', 'srcset', false, 'eeee1002-0000-4000-8000-000000000002'),
  ('ffff1002-0000-4000-8000-000000000004', 'class', false, 'eeee1002-0000-4000-8000-000000000002'),

  ('ffff1003-0000-4000-8000-000000000001', 'Context API', true,  'eeee1003-0000-4000-8000-000000000003'),
  ('ffff1003-0000-4000-8000-000000000002', 'localStorage', false, 'eeee1003-0000-4000-8000-000000000003'),
  ('ffff1003-0000-4000-8000-000000000003', 'CSS Modules', false, 'eeee1003-0000-4000-8000-000000000003'),
  ('ffff1003-0000-4000-8000-000000000004', 'fetch', false, 'eeee1003-0000-4000-8000-000000000003')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------
-- Candidatures (pour peupler "Mes offres" et "Mes tests")
-- ---------------------------------------------------------------------
INSERT INTO offer.applications (collaborator_id, task_id, motivation_message, status) VALUES
  ('22222222-2222-4222-8222-222222222222', 'cccc1001-0000-4000-8000-000000000001', 'Je maîtrise l''intégration responsive et l''accessibilité web.', 'sent'),
  ('22222222-2222-4222-8222-222222222222', 'cccc1002-0000-4000-8000-000000000002', 'J''ai déjà conçu plusieurs maquettes Figma pour des PME.', 'sent'),
  ('33333333-3333-4333-8333-333333333333', 'cccc1004-0000-4000-8000-000000000004', 'Expérience confirmée sur GitLab CI et Docker.', 'sent')
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------
-- Profils métier / CV des collaborateurs de test
-- ---------------------------------------------------------------------
INSERT INTO identity.job_profiles (id, title, rank, collaborator_id) VALUES
  ('77771001-0000-4000-8000-000000000001', 'Développeuse front-end', 1, '22222222-2222-4222-8222-222222222222'),
  ('77771002-0000-4000-8000-000000000002', 'Intégratrice web', 2, '22222222-2222-4222-8222-222222222222'),
  ('77771003-0000-4000-8000-000000000003', 'Ingénieur DevOps', 1, '33333333-3333-4333-8333-333333333333')
ON CONFLICT (id) DO NOTHING;

INSERT INTO identity.cvs (id, function, biography, collaborator_id) VALUES
  ('88881001-0000-4000-8000-000000000001', 'Développeuse front-end',
   'Développeuse web avec 4 ans d''expérience sur React, Next.js et l''accessibilité. J''aime livrer des interfaces propres et rapides.',
   '22222222-2222-4222-8222-222222222222'),
  ('88881002-0000-4000-8000-000000000002', 'Ingénieur DevOps',
   'Ingénieur infrastructure spécialisé en Docker, CI/CD et supervision. J''automatise les déploiements pour fiabiliser les équipes produit.',
   '33333333-3333-4333-8333-333333333333')
ON CONFLICT (id) DO NOTHING;

INSERT INTO identity.experiences (id, name, start_date, end_date, activity, cv_id) VALUES
  ('99991001-0000-4000-8000-000000000001', 'Agence Digitale Cotonou', '2022-01-01', NULL, 'Développement d''interfaces React et intégration de maquettes Figma', '88881001-0000-4000-8000-000000000001'),
  ('99991002-0000-4000-8000-000000000002', 'startup local', '2020-03-01', '2021-12-31', 'Intégration HTML/CSS/JS de sites vitrines', '88881001-0000-4000-8000-000000000001'),
  ('99991003-0000-4000-8000-000000000003', 'CloudOps SARL', '2021-06-01', NULL, 'Mise en place de pipelines CI/CD et conteneurisation Docker', '88881002-0000-4000-8000-000000000002')
ON CONFLICT (id) DO NOTHING;

INSERT INTO identity.cv_skills (cv_id, skill_id, function) VALUES
  ('88881001-0000-4000-8000-000000000001', 'aaaa1001-0000-4000-8000-000000000001', 'Intégration de maquettes'),
  ('88881001-0000-4000-8000-000000000001', 'aaaa1008-0000-4000-8000-000000000008', 'Design system'),
  ('88881002-0000-4000-8000-000000000002', 'aaaa1004-0000-4000-8000-000000000004', 'CI/CD et Docker')
ON CONFLICT DO NOTHING;

COMMIT;
