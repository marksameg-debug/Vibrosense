"""Optional hardware telemetry only. Do not run alongside another sensor driver."""
import math
import os
import struct
import time
from sender import Sender, telemetry, now


def ntc(code, fixed, r25, beta, position):
    if not 0 < code < 1023:
        raise ValueError('ADC rail')
    ratio = code / (1023 - code)
    if position not in ('ground','reference'):
        raise ValueError('Unknown divider')
    resistance = fixed * (ratio if position == 'ground' else 1 / ratio)
    return 1 / (1 / 298.15 + math.log(resistance / r25) / beta) - 273.15


def summarize(samples):
    out = {}
    for axis,values in zip('XYZ',zip(*samples)):
        mean = sum(values) / len(values)
        centered = [x - mean for x in values]
        out[axis+'_RMS'] = math.sqrt(sum(x*x for x in centered)/len(values))
        out[axis+'_Peak'] = max(map(abs,centered))
    return out


def collect():
    import spidev
    from smbus2 import SMBus
    env = os.environ
    address = int(env.get('VS_ADDRESS','0x68'),0)
    channel = int(env['VS_CHANNEL'])
    fixed,r25,beta = (float(env[k]) for k in ('VS_FIXED','VS_R25','VS_BETA'))
    position = env['VS_NTC_SIDE']
    if min(fixed,r25,beta)<=0 or channel not in range(8) or position not in ('ground','reference'):
        raise ValueError('Check NTC configuration')
    period = float(env.get('VS_INTERVAL','1'))
    hz = float(env.get('VS_POLL_HZ','100'))
    if not .2 <= period <= 60 or not 10 <= hz <= 500:
        raise ValueError('Invalid summary cadence or polling target')
    spi = spidev.SpiDev()
    spi.open(int(env.get('VS_SPI_BUS','0')),int(env.get('VS_SPI_CS','0')))
    spi.max_speed_hz = 500000
    spi.mode = 0
    sender = Sender(env.get('VS_DB','queue.sqlite'))
    with SMBus(int(env.get('VS_BUS','1'))) as bus:
        if bus.read_byte_data(address,0x75)&0x7e != 0x68:
            raise ValueError('Check MPU6050 identity')
        bus.write_byte_data(address,0x6b,0)
        time.sleep(.12)
        scale = (16384,8192,4096,2048)[(bus.read_byte_data(address,0x1c)>>3)&3]
        while True:
            start = target = time.monotonic()
            samples, flags = [], {'nominal sensitivity; unvalidated sensor pipeline'}
            while time.monotonic()-start < period:
                try:
                    xyz = struct.unpack('>hhh',bytes(bus.read_i2c_block_data(address,0x3b,6)))
                    if any(abs(x)>=32767 for x in xyz):
                        flags.add('possible clipping')
                    samples.append([x/scale for x in xyz])
                except OSError:
                    flags.add('I2C read error')
                target += 1/hz
                time.sleep(max(0,target-time.monotonic()))
            elapsed = time.monotonic()-start
            at = now()
            try:
                _,hi,lo = spi.xfer2([1,(8+channel)<<4,0])
                temperature = ntc(((hi&3)<<8)|lo,fixed,r25,beta,position)
            except (OSError,ValueError,ZeroDivisionError):
                flags.add('NTC unavailable')
                temperature = None
            valid = len(samples)>1
            if not valid:
                flags.add('insufficient vibration samples')
            sender.submit(telemetry(temperature, summarize(samples) if valid else {},
                'g', len(samples)/elapsed if valid else None, elapsed,
                calibration=env.get('VS_CALIBRATION'),schema='mpu6050-mean-removed-beta-v1',
                flags=sorted(flags),at=at,clock=env.get('VS_CLOCK','unknown')))


if __name__ == '__main__':
    collect()
