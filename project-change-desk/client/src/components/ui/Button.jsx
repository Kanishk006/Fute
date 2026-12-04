// One button implementation for the whole app.
//   <Button variant="primary" loading={saving} icon="upload">Upload</Button>
//   <ButtonLink to="/reviews" variant="secondary">Open reviews</ButtonLink>
// variant: primary | secondary | success | danger | danger-solid | ghost
// size: md | sm      iconOnly: square button (requires an aria-label)
import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';

function classes({ variant = 'secondary', size = 'md', block, iconOnly, className }) {
  return [
    'btn',
    variant !== 'secondary' && `btn--${variant}`,
    size === 'sm' && 'btn--sm',
    block && 'btn--block',
    iconOnly && 'btn--icon',
    className,
  ]
    .filter(Boolean)
    .join(' ');
}

function Content({ icon, iconRight, loading, loadingText, children }) {
  return (
    <>
      {loading ? <span className="btn__spinner" aria-hidden="true" /> : icon && <Icon name={icon} />}
      {loading && loadingText ? loadingText : children}
      {iconRight && !loading && <Icon name={iconRight} />}
    </>
  );
}

export default function Button({
  variant,
  size,
  block,
  iconOnly,
  icon,
  iconRight,
  loading = false,
  loadingText,
  disabled,
  className,
  type = 'button',
  children,
  ...rest
}) {
  return (
    <button
      type={type}
      className={classes({ variant, size, block, iconOnly, className })}
      disabled={disabled || loading} // also prevents double submission
      aria-busy={loading || undefined}
      {...rest}
    >
      <Content icon={icon} iconRight={iconRight} loading={loading} loadingText={loadingText}>
        {children}
      </Content>
    </button>
  );
}

export function ButtonLink({ variant, size, block, iconOnly, icon, iconRight, className, children, ...rest }) {
  return (
    <Link className={classes({ variant, size, block, iconOnly, className })} {...rest}>
      <Content icon={icon} iconRight={iconRight}>
        {children}
      </Content>
    </Link>
  );
}
