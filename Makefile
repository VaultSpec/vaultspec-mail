.PHONY: check up down reset logs smoke test
up:    ; docker compose up -d --build --wait
down:  ; docker compose down
reset: ; docker compose down -v
logs:  ; docker compose logs -f --tail=100
smoke: ; ./scripts/smoke.sh
test:  ; cd server && npm test

check:
	./scripts/check.sh
