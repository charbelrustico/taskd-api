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

-- =====================================================================
-- Compléments : exemples par compte (offres / tâches / CV)
-- =====================================================================

-- Compte complet "both" : permet de tester tous les écrans avec un seul login
INSERT INTO identity.users
  (id, last_name, first_name, username, profession, phone_number, email, password_hash, accept_cgu)
VALUES
  ('44444444-4444-4444-8444-444444444444', 'Sègbèya', 'Grâce', 'grace.demo', 'Consultante digitale polyvalente', '+2290197110004', 'demo@test.taskd', '$argon2id$v=19$m=19456,t=2,p=1$rmKT/KOYfj+3wHXc9MBpWg$PHNLOHAz/6OrePeDYkBoY32aMuimj/InNUHiKktjRVI', true)
ON CONFLICT (id) DO NOTHING;

INSERT INTO identity.delegators (user_id) VALUES ('44444444-4444-4444-8444-444444444444')
ON CONFLICT DO NOTHING;
INSERT INTO identity.collaborators (user_id) VALUES ('44444444-4444-4444-8444-444444444444')
ON CONFLICT DO NOTHING;

-- Offres complémentaires
--  bbbb1004 : offre BROUILLON du délégueur (tester édition/publication)
--  bbbb1005 : offre publiée du compte both@test.taskd
--  bbbb1006 : offre publiée du compte demo@test.taskd
INSERT INTO offer.offers (id, name, min_budget, max_budget, currency, description, delegator_id) VALUES
  ('bbbb1004-0000-4000-8000-000000000004', 'Campagne de lancement produit', 150000, 500000, 'XOF', 'Préparation des visuels et du contenu pour le lancement du nouveau produit.', '11111111-1111-4111-8111-111111111111'),
  ('bbbb1005-0000-4000-8000-000000000005', 'Assistant IA de support client', 400000, 1000000, 'XOF', 'Prototypage d''un assistant conversationnel pour le support de niveau 1.', '33333333-3333-4333-8333-333333333333'),
  ('bbbb1006-0000-4000-8000-000000000006', 'Refonte identité visuelle', 120000, 350000, 'XOF', 'Création d''un logo, d''une charte graphique et de templates de communication.', '44444444-4444-4444-8444-444444444444')
ON CONFLICT (id) DO NOTHING;

-- Tâches complémentaires
--  cccc1005 : tâche BROUILLON (édition / publication)
--  cccc1006 : tâche publiée IA (both@test.taskd)
--  cccc1007 : tâche publiée Marketing (demo@test.taskd)
INSERT INTO offer.tasks
  (id, name, description, deadline, status, min_budget, max_budget, required_level, places_count, offer_id)
VALUES
  ('cccc1005-0000-4000-8000-000000000005', 'Rédaction des textes de lancement',
   'Rédiger les textes de la page produit, des communiqués et des publications réseaux sociaux en français clair.',
   now() + interval '25 days', 'draft', 60000, 150000, 'beginner', 1, 'bbbb1004-0000-4000-8000-000000000004'),
  ('cccc1006-0000-4000-8000-000000000006', 'Entraînement d''un chatbot FAQ',
   'Construire et évaluer un assistant conversationnel sur la base documentaire FAQ, avec mesure de la précision des réponses.',
   now() + interval '50 days', 'published', 250000, 600000, 'confirmed', 1, 'bbbb1005-0000-4000-8000-000000000005'),
  ('cccc1007-0000-4000-8000-000000000007', 'Création du logo et de la charte',
   'Proposer trois pistes de logo vectoriel, déclinaisons et un guide de charte graphique complet en PDF.',
   now() + interval '35 days', 'published', 80000, 200000, 'intermediate', 1, 'bbbb1006-0000-4000-8000-000000000006')
ON CONFLICT (id) DO NOTHING;

INSERT INTO offer.task_skills (task_id, skill_id) VALUES
  ('cccc1005-0000-4000-8000-000000000005', 'aaaa1003-0000-4000-8000-000000000003'),
  ('cccc1006-0000-4000-8000-000000000006', 'aaaa1006-0000-4000-8000-000000000006'),
  ('cccc1006-0000-4000-8000-000000000006', 'aaaa1002-0000-4000-8000-000000000002'),
  ('cccc1007-0000-4000-8000-000000000007', 'aaaa1001-0000-4000-8000-000000000001'),
  ('cccc1007-0000-4000-8000-000000000007', 'aaaa1003-0000-4000-8000-000000000003')
ON CONFLICT DO NOTHING;

-- Quiz complémentaires
INSERT INTO offer.quizzes (id, title, task_id) VALUES
  ('dddd1003-0000-4000-8000-000000000003', 'Quiz IA appliquée', 'cccc1006-0000-4000-8000-000000000006'),
  ('dddd1004-0000-4000-8000-000000000004', 'Quiz identité visuelle', 'cccc1007-0000-4000-8000-000000000007')
ON CONFLICT (id) DO NOTHING;

INSERT INTO offer.questions (id, statement, duration_seconds, quiz_id) VALUES
  ('eeee1004-0000-4000-8000-000000000004', 'Quelle technique permet d''ancrer un chatbot sur une base documentaire privée ?', 60, 'dddd1003-0000-4000-8000-000000000003'),
  ('eeee1005-0000-4000-8000-000000000005', 'Quel format vectoriel est adapté à un logo imprimable ?', 60, 'dddd1004-0000-4000-8000-000000000004')
ON CONFLICT (id) DO NOTHING;

INSERT INTO offer.options (id, title, is_correct, question_id) VALUES
  ('ffff1004-0000-4000-8000-000000000001', 'RAG (Retrieval-Augmented Generation)', true,  'eeee1004-0000-4000-8000-000000000004'),
  ('ffff1004-0000-4000-8000-000000000002', 'Fine-tuning uniquement', false, 'eeee1004-0000-4000-8000-000000000004'),
  ('ffff1004-0000-4000-8000-000000000003', 'Prompt sans contexte', false, 'eeee1004-0000-4000-8000-000000000004'),
  ('ffff1004-0000-4000-8000-000000000004', 'Cache navigateur', false, 'eeee1004-0000-4000-8000-000000000004'),

  ('ffff1005-0000-4000-8000-000000000001', 'SVG', true,  'eeee1005-0000-4000-8000-000000000005'),
  ('ffff1005-0000-4000-8000-000000000002', 'JPEG', false, 'eeee1005-0000-4000-8000-000000000005'),
  ('ffff1005-0000-4000-8000-000000000003', 'BMP', false, 'eeee1005-0000-4000-8000-000000000005'),
  ('ffff1005-0000-4000-8000-000000000004', 'GIF animé', false, 'eeee1005-0000-4000-8000-000000000005')
ON CONFLICT (id) DO NOTHING;

-- Candidatures complémentaires (chaque compte collaborateur a des candidatures)
INSERT INTO offer.applications (collaborator_id, task_id, motivation_message, status) VALUES
  ('22222222-2222-4222-8222-222222222222', 'cccc1006-0000-4000-8000-000000000006', 'Je travaille sur des projets IA et Python en parallèle du front-end.', 'sent'),
  ('33333333-3333-4333-8333-333333333333', 'cccc1001-0000-4000-8000-000000000001', 'Je peux aussi intervenir sur l''intégration et la performance web.', 'sent'),
  ('44444444-4444-4444-8444-444444444444', 'cccc1001-0000-4000-8000-000000000001', 'Profil polyvalent design + intégration pour cette refonte.', 'sent'),
  ('44444444-4444-4444-8444-444444444444', 'cccc1004-0000-4000-8000-000000000004', 'Habituée aux pipelines Docker et GitLab CI.', 'sent')
ON CONFLICT DO NOTHING;

-- Profils métier / CV complémentaires
INSERT INTO identity.job_profiles (id, title, rank, collaborator_id) VALUES
  ('77771004-0000-4000-8000-000000000004', 'UX Designer', 3, '22222222-2222-4222-8222-222222222222'),
  ('77771005-0000-4000-8000-000000000005', 'Architecte cloud', 2, '33333333-3333-4333-8333-333333333333'),
  ('77771006-0000-4000-8000-000000000006', 'Consultante digitale', 1, '44444444-4444-4444-8444-444444444444'),
  ('77771007-0000-4000-8000-000000000007', 'Chargée de communication', 2, '44444444-4444-4444-8444-444444444444')
ON CONFLICT (id) DO NOTHING;

INSERT INTO identity.cvs (id, function, biography, collaborator_id) VALUES
  ('88881003-0000-4000-8000-000000000003', 'Consultante digitale',
   'Consultante polyvalente entre design, marketing et technique. J''accompagne les PME dans la modernisation de leur présence en ligne.',
   '44444444-4444-4444-8444-444444444444')
ON CONFLICT (id) DO NOTHING;

INSERT INTO identity.experiences (id, name, start_date, end_date, activity, cv_id) VALUES
  ('99991004-0000-4000-8000-000000000004', 'Studio UX Abomey', '2024-02-01', NULL, 'Recherche utilisateur et prototypes Figma', '88881001-0000-4000-8000-000000000001'),
  ('99991005-0000-4000-8000-000000000005', 'Datacenter Bénin', '2019-01-01', '2021-05-31', 'Administration serveurs Linux et sauvegardes', '88881002-0000-4000-8000-000000000002'),
  ('99991006-0000-4000-8000-000000000006', 'Agence Constellation', '2022-05-01', NULL, 'Direction artistique, identité visuelle et campagnes digitales', '88881003-0000-4000-8000-000000000003')
ON CONFLICT (id) DO NOTHING;

INSERT INTO identity.cv_skills (cv_id, skill_id, function) VALUES
  ('88881001-0000-4000-8000-000000000001', 'aaaa1006-0000-4000-8000-000000000006', 'Automatisation de tests'),
  ('88881001-0000-4000-8000-000000000001', 'aaaa1003-0000-4000-8000-000000000003', 'Rédaction de contenus'),
  ('88881002-0000-4000-8000-000000000002', 'aaaa1006-0000-4000-8000-000000000006', 'Supervision'),
  ('88881002-0000-4000-8000-000000000002', 'aaaa1007-0000-4000-8000-000000000007', 'Support applicatif'),
  ('88881003-0000-4000-8000-000000000003', 'aaaa1001-0000-4000-8000-000000000001', 'Direction artistique'),
  ('88881003-0000-4000-8000-000000000003', 'aaaa1003-0000-4000-8000-000000000003', 'Stratégie de contenu'),
  ('88881003-0000-4000-8000-000000000003', 'aaaa1008-0000-4000-8000-000000000008', 'Maquettage')
ON CONFLICT DO NOTHING;

COMMIT;
