import antfu from '@antfu/eslint-config'

export default antfu(
  {
    vue: true,
    typescript: true,
    formatters: true,
  },
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/out/**',
      '**/release/**',
    ],
  },
  {
    // 配置文件（package.json / pnpm-workspace.yaml 等）保留开发者自己的键组织顺序
    files: ['**/*.json', '**/*.yaml', '**/*.yml'],
    rules: {
      'jsonc/sort-keys': 'off',
      'yaml/sort-keys': 'off',
    },
  },
)
