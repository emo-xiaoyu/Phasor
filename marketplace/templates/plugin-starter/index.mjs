export default {
  async onActivate(ctx) {
    ctx.logger.info(`Starter plugin activated: ${ctx.pluginId}`);
  },
  mcpTools: {
    async starter_workspace_stats(_args, ctx) {
      const listed = ctx.workspace.listFiles({ maxFiles: 600 });
      const byExt = {};
      for (const f of listed.files) {
        const ext = f.ext || '(no-ext)';
        byExt[ext] = (byExt[ext] || 0) + 1;
      }
      const topExtensions = Object.entries(byExt)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([ext, count]) => ({ ext, count }));
      return {
        root: listed.root,
        totalFiles: listed.files.length,
        topExtensions
      };
    }
  }
};
