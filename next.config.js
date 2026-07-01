/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['@prisma/client', 'xlsx', 'formidable', 'pdf-parse'],
}
module.exports = nextConfig
