# Deploy en Oracle Free (VM + Nginx + PM2)

Esta guia sirve para tu proyecto actual:
- Frontend: React + Vite
- Backend: Express + Prisma
- BD: PostgreSQL (externa o en la misma VM)

## 1) Preparar la instancia Oracle

1. Crea o usa una VM Ubuntu 22.04 en Oracle Cloud Free.
2. En Networking de Oracle, abre puertos de ingreso:
   - 22 (SSH)
   - 80 (HTTP)
   - 443 (HTTPS)
3. Si usas Ubuntu con UFW:

```bash
sudo ufw allow 22
sudo ufw allow 80
sudo ufw allow 443
sudo ufw enable
```

## 2) Conectar por SSH

Desde tu PC:

```bash
ssh -i /ruta/a/tu/llave.pem ubuntu@IP_PUBLICA
```

## 3) Instalar dependencias del servidor

```bash
sudo apt update
sudo apt install -y nginx git curl
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
node -v
npm -v
```

## 4) Subir el proyecto

Opcion A (recomendada): git clone

```bash
git clone <URL_DE_TU_REPO> app
cd app
```

Opcion B: subir carpeta con scp o rsync desde tu PC.

## 5) Backend: variables y arranque

En la carpeta backend crea .env:

```bash
cd backend
nano .env
```

Contenido sugerido:

```env
NODE_ENV=production
PORT=5000
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DBNAME?schema=public
JWT_SECRET=CAMBIA_ESTE_SECRETO_LARGO
AUTO_SEED_ADMIN=true
ADMIN_SEED_EMAIL=admin@tuapp.com
ADMIN_SEED_PASSWORD=CAMBIA_ESTA_CLAVE
ADMIN_SEED_NAME=Administrador
```

Instalar y preparar Prisma:

```bash
npm install
npm run prisma:generate
npm run migrate:deploy
```

Levantar backend con PM2:

```bash
pm2 start npm --name backend -- start
pm2 save
pm2 startup
```

Prueba local en la VM:

```bash
curl http://127.0.0.1:5000/api
```

## 6) Frontend: build para produccion

```bash
cd ../frontend
npm install
VITE_API_URL=/api npm run build
```

Esto genera frontend/dist para servir desde Nginx.

## 7) Nginx: servir frontend y proxyear /api al backend

Crea configuracion:

```bash
sudo nano /etc/nginx/sites-available/app
```

Contenido:

```nginx
server {
	listen 80;
	server_name TU_DOMINIO_O_IP;

	root /home/ubuntu/app/frontend/dist;
	index index.html;

	location / {
		try_files $uri $uri/ /index.html;
	}

	location /api/ {
		proxy_pass http://127.0.0.1:5000/api/;
		proxy_http_version 1.1;
		proxy_set_header Upgrade $http_upgrade;
		proxy_set_header Connection 'upgrade';
		proxy_set_header Host $host;
		proxy_cache_bypass $http_upgrade;
		proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
		proxy_set_header X-Forwarded-Proto $scheme;
	}
}
```

Activar sitio y reiniciar Nginx:

```bash
sudo ln -s /etc/nginx/sites-available/app /etc/nginx/sites-enabled/app
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t
sudo systemctl restart nginx
```

## 8) HTTPS con Certbot (si tienes dominio)

1. Apunta un A record del dominio a la IP publica de Oracle.
2. Instala certbot y habilita SSL:

```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d tudominio.com -d www.tudominio.com
```

## 9) Verificacion final

1. Abre http://TU_DOMINIO_O_IP
2. Revisa backend:

```bash
pm2 logs backend --lines 100
```

3. Revisa nginx:

```bash
sudo tail -n 100 /var/log/nginx/error.log
```

## 10) Actualizar la app luego de cambios

```bash
cd ~/app
git pull

cd backend
npm install
npm run prisma:generate
npm run migrate:deploy
pm2 restart backend

cd ../frontend
npm install
VITE_API_URL=/api npm run build
sudo systemctl reload nginx
```

## Notas de este proyecto

- El frontend ahora soporta VITE_API_URL; en produccion usa /api.
- El backend ya incluye scripts utiles:
  - npm run start
  - npm run prisma:generate
  - npm run migrate:deploy
