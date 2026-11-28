const fs = require('fs');

function read(p){ return fs.readFileSync(p, 'utf8').replace(/\r\n/g, '\n'); }
function write(p, s){ fs.writeFileSync(p, s, 'utf8'); }

function eachConflict(text, fn){
  let out = '';
  let i = 0;
  let idx = 0;
  while (true) {
    const start = text.indexOf('<<<<<<< HEAD', i);
    if (start === -1) { out += text.slice(i); break; }
    const mid = text.indexOf('\n=======\n', start);
    const end = text.indexOf('\n>>>>>>> upstream/master', start);
    if (mid === -1 || end === -1) throw new Error('malformed conflict at ' + start);
    out += text.slice(i, start);
    const head = text.slice(start + '<<<<<<< HEAD\n'.length, mid);
    const theirs = text.slice(mid + '\n=======\n'.length, end);
    out += fn(head, theirs, idx++);
    i = end + '\n>>>>>>> upstream/master'.length;
  }
  return out;
}

// ---------- nomount.c ----------
const cp = 'kernel/src/nomount.c';
let cs = read(cp);
cs = eachConflict(cs, (head, theirs) => {
  if (head.includes('nm_get_nm_iop(smp_load_acquire(&old_dir->i_op))')) {
    return [
      '    orig_iop = nm_get_real_iop(old_dir);',
      '    if (orig_iop && orig_iop->rename)',
      '        return orig_iop->rename(IDMAP_CALL old_dir, old_dentry, new_dir, new_dentry',
      '#if LINUX_VERSION_CODE >= KERNEL_VERSION(4, 5, 0)',
      '                                     , flags',
      '#endif',
      '        );',
      ''
    ].join('\n');
  }
  if (head.includes('nm_clear_dops_sb(nm_sop->sb)')) {
    return [
      '        struct super_block *sb = nm_sop->sb;',
      '',
      '        nm_clear_dops_sb(sb);',
      '        shrink_dcache_sb(sb);',
      '#if LINUX_VERSION_CODE >= KERNEL_VERSION(4, 5, 0)',
      '        spin_lock(&sb->s_inode_list_lock);',
      '        list_for_each_entry(inode, &sb->s_inodes, i_sb_list)',
      '            nm_destroy_hijacked_inode(inode);',
      '        spin_unlock(&sb->s_inode_list_lock);',
      '#endif',
      '        nm_unhook_superblock_locked(nm_sop);',
      '        nm_debug("Successfully cured superblock for dev: 0x%x\\n", sb->s_dev);',
      ''
    ].join('\n');
  }
  throw new Error('unknown conflict in nomount.c: ' + head.slice(0, 80));
});
write(cp, cs);

// ---------- nomount.h ----------
const hp = 'kernel/src/nomount.h';
let hs = read(hp);
hs = eachConflict(hs, (head, theirs) => {
  if (head.includes('3.18 compatibility')) return head;         // keep our compat block
  if (head.includes('DEFINE_HASHTABLE')) {
    return 'static DEFINE_HASHTABLE(nm_leaves_ht, NM_LEAF_HT_BITS);\nstatic struct mutex nm_mutex;\n';
  }
  throw new Error('unknown conflict in nomount.h: ' + head.slice(0, 80));
});
write(hp, hs);

console.log('resolved');
