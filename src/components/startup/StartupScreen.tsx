import loaderGif from '../../assets/loader.gif';

interface StartupScreenProps {
  /** Share of the template files indexed, 0..1; undefined while unknown. */
  progress?: number;
  message: string;
}

/** LT3: shown while the server starts and indexes the templates. */
export function StartupScreen({ progress, message }: StartupScreenProps) {
  const percent = progress === undefined ? undefined : Math.round(progress * 100);
  return (
    <div className="startup-screen">
      <img className="startup-screen__image" src={loaderGif} alt="" />
      <div
        className="startup-screen__bar"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div
          className={
            'startup-screen__fill' + (percent === undefined ? ' startup-screen__fill--unknown' : '')
          }
          style={percent === undefined ? undefined : { width: `${percent}%` }}
        />
      </div>
      <p className="startup-screen__message">
        {message}
        {percent !== undefined && ` ${percent}%`}
      </p>
    </div>
  );
}
